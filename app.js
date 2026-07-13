const parseDate = d3.utcParse("%Y-%m-%d");
const formatDate = d3.utcFormat("%b %d, %Y");
const formatDateShort = d3.utcFormat("%b %Y");
const formatMonthDay = d3.utcFormat("%b %d, %Y");
const formatComma = d3.format(",");
const formatShort = (value) => d3.format(".3~s")(value).replace("G", "B");
const formatPct = d3.format(".2%");

const COLORS = {
  teal: "#0f766e",
  blue: "#315e9d",
  rust: "#b64b3c",
  gold: "#b98222",
  gray: "#7a8791",
  paleBlue: "#dce8f7",
  paleTeal: "#d2ebe7"
};

const params = {
  scene: 0,
  metric: "cases",
  selectedState: "Pennsylvania",
  scatterZoom: d3.zoomIdentity
};

const sceneCopy = [
  {
    title: "The national story was a sequence of waves",
    body: "Cumulative totals summarize the pandemic, but the timeline shows distinct phases. The largest seven-day average for new cases arrived during the Omicron surge in January 2022, while the highest seven-day average for deaths occurred a year earlier. Hover or tap the line chart for exact values."
  },
  {
    title: "The largest case totals are mostly scale stories",
    body: "By the final date in the data, the highest cumulative case counts belonged to large states such as California, Texas, Florida, and New York. Ranking states by a different metric changes what the viewer notices."
  },
  {
    title: "Case fatality ratio changes the ranking",
    body: "The fatality ratio divides deaths by confirmed cases. It is not a complete measure of risk, but it reveals that states with smaller case totals can rank higher when the question shifts from scale to share of cases that ended in death."
  }
];

let dataset = null;
let resizeTimer = null;

const svg = d3.select("#chart");
const tooltip = d3.select("#tooltip");

loadData();

async function loadData() {
  try {
    const rows = await d3.csv("us-states.csv", (d) => ({
      date: parseDate(d.date),
      state: d.state,
      fips: d.fips,
      cases: +d.cases,
      deaths: +d.deaths
    }));

    dataset = prepareData(rows);
    populateSummary();
    populateStateSelect();
    bindEvents();
    render();

    const frame = document.querySelector("#chartFrame");
    if (window.ResizeObserver && frame) {
      const observer = new ResizeObserver(() => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(render, 80);
      });
      observer.observe(frame);
    }
  } catch (error) {
    d3.select("#sceneTitle").text("The CSV could not be loaded");
    d3.select("#sceneBody").text("Run this folder from a local web server or GitHub Pages so D3 can request us-states.csv.");
    console.error(error);
  }
}

function prepareData(rows) {
  const cleanRows = rows
    .filter((d) => d.date && Number.isFinite(d.cases) && Number.isFinite(d.deaths))
    .sort((a, b) => d3.ascending(a.date, b.date) || d3.ascending(a.state, b.state));

  const national = d3.rollups(
    cleanRows,
    (values) => ({
      cases: d3.sum(values, (d) => d.cases),
      deaths: d3.sum(values, (d) => d.deaths)
    }),
    (d) => +d.date
  )
    .map(([time, values]) => ({ date: new Date(+time), ...values }))
    .sort((a, b) => d3.ascending(a.date, b.date));

  national.forEach((d, index) => {
    const previous = index > 0 ? national[index - 1] : { cases: 0, deaths: 0 };
    d.dailyCases = Math.max(0, d.cases - previous.cases);
    d.dailyDeaths = Math.max(0, d.deaths - previous.deaths);
  });

  national.forEach((d, index) => {
    const start = Math.max(0, index - 6);
    const window = national.slice(start, index + 1);
    d.avgCases = d3.mean(window, (item) => item.dailyCases);
    d.avgDeaths = d3.mean(window, (item) => item.dailyDeaths);
  });

  const finalDate = d3.max(cleanRows, (d) => d.date);
  const finalStates = cleanRows
    .filter((d) => +d.date === +finalDate)
    .map((d) => ({
      ...d,
      cfr: d.cases > 0 ? d.deaths / d.cases : 0
    }))
    .sort((a, b) => d3.ascending(a.state, b.state));

  const stateSeries = d3.group(cleanRows, (d) => d.state);
  for (const values of stateSeries.values()) {
    values.sort((a, b) => d3.ascending(a.date, b.date));
  }

  const totalCases = d3.sum(finalStates, (d) => d.cases);
  const totalDeaths = d3.sum(finalStates, (d) => d.deaths);

  const statesForCfr = finalStates.filter((d) => d.cases >= 100000);

  return {
    rows: cleanRows,
    national,
    finalDate,
    finalStates,
    stateSeries,
    minDate: d3.min(cleanRows, (d) => d.date),
    maxDate: finalDate,
    totalCases,
    totalDeaths,
    nationalCfr: totalDeaths / totalCases,
    peakAvgCases: d3.greatest(national, (d) => d.avgCases),
    peakAvgDeaths: d3.greatest(national, (d) => d.avgDeaths),
    topCfrStates: [...statesForCfr].sort((a, b) => d3.descending(a.cfr, b.cfr)).slice(0, 7)
  };
}

function populateSummary() {
  d3.select("#dateRange").text(`${formatDate(dataset.minDate)} to ${formatDate(dataset.maxDate)}`);
  d3.select("#totalCases").text(formatShort(dataset.totalCases));
  d3.select("#totalDeaths").text(formatShort(dataset.totalDeaths));
  d3.select("#nationalCfr").text(formatPct(dataset.nationalCfr));
}

function populateStateSelect() {
  const select = d3.select("#stateSelect");
  select
    .selectAll("option")
    .data(dataset.finalStates)
    .join("option")
    .attr("value", (d) => d.state)
    .property("selected", (d) => d.state === params.selectedState)
    .text((d) => d.state);
}

function bindEvents() {
  d3.selectAll("[data-scene]").on("click", (event) => {
    params.scene = +event.currentTarget.dataset.scene;
    if (params.scene === 2) {
      params.metric = "cfr";
      d3.select("#metricSelect").property("value", params.metric);
    }
    render();
  });

  d3.select("#prevButton").on("click", () => {
    params.scene = Math.max(0, params.scene - 1);
    render();
  });

  d3.select("#nextButton").on("click", () => {
    params.scene = Math.min(sceneCopy.length - 1, params.scene + 1);
    if (params.scene === 2) {
      params.metric = "cfr";
      d3.select("#metricSelect").property("value", params.metric);
    }
    render();
  });

  d3.select("#metricSelect").on("change", (event) => {
    params.metric = event.target.value;
    render();
  });

  d3.select("#stateSelect").on("change", (event) => {
    params.selectedState = event.target.value;
    render();
  });

  d3.select("#resetZoomButton").on("click", () => {
    params.scatterZoom = d3.zoomIdentity;
    render();
  });
}

function render() {
  if (!dataset) return;

  hideTooltip();
  updateUi();
  svg.selectAll("*").remove();
  svg.on(".zoom", null);

  const width = 1080;
  const height = 620;
  svg.attr("viewBox", `0 0 ${width} ${height}`);

  if (params.scene === 0) {
    renderNationalTimeline(width, height);
  } else if (params.scene === 1) {
    renderStateRanking(width, height);
  } else {
    renderFatalityScatter(width, height);
  }
}

function updateUi() {
  const copy = sceneCopy[params.scene];
  d3.select("#sceneTitle").text(copy.title);
  d3.select("#sceneBody").text(copy.body);

  d3.selectAll("[data-scene]").classed("is-active", function () {
    return +this.dataset.scene === params.scene;
  }).attr("aria-current", function () {
    return +this.dataset.scene === params.scene ? "step" : null;
  });

  d3.select("#prevButton").property("disabled", params.scene === 0);
  d3.select("#nextButton").property("disabled", params.scene === sceneCopy.length - 1);

  const showControls = params.scene > 0;
  d3.select("#controlsPanel").classed("is-hidden", !showControls);
  d3.select("#metricField").style("display", params.scene === 1 ? "grid" : "none");
  d3.select("#stateField").style("display", params.scene > 0 ? "grid" : "none");
  d3.select("#resetZoomButton").classed("is-hidden", params.scene !== 2);
  d3.select("#metricSelect").property("value", params.metric);
  d3.select("#stateSelect").property("value", params.selectedState);
  d3.select("#controlHelp").text(params.scene === 1
    ? "Use the metric and state controls, or click a bar to focus a state."
    : "Zoom or drag inside the chart to separate overlapping points; click a point to focus it.");
}

function renderNationalTimeline(width, height) {
  const margin = { top: 126, right: 88, bottom: 50, left: 78 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

  const x = d3.scaleUtc()
    .domain(d3.extent(dataset.national, (d) => d.date))
    .range([0, innerWidth]);

  const yCases = d3.scaleLinear()
    .domain([0, d3.max(dataset.national, (d) => d.avgCases) * 1.12])
    .nice()
    .range([innerHeight, 0]);

  const yDeaths = d3.scaleLinear()
    .domain([0, d3.max(dataset.national, (d) => d.avgDeaths) * 1.18])
    .nice()
    .range([innerHeight, 0]);

  drawGrid(g, innerWidth, innerHeight, yCases);
  drawChartTitle(g, "U.S. seven-day averages", 0, -88);

  const xAxis = d3.axisBottom(x).ticks(width < 900 ? 5 : 8).tickSizeOuter(0);
  const yCasesAxis = d3.axisLeft(yCases).ticks(6).tickFormat((d) => formatShort(d));
  const yDeathsAxis = d3.axisRight(yDeaths).ticks(6).tickFormat((d) => formatShort(d));

  g.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${innerHeight})`)
    .call(xAxis);

  g.append("g")
    .attr("class", "axis")
    .call(yCasesAxis);

  g.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(${innerWidth},0)`)
    .call(yDeathsAxis);

  addVerticalAxisLabel(g, "Cases, 7-day average", -56, innerHeight / 2, COLORS.gray);
  addVerticalAxisLabel(g, "Deaths, 7-day average", innerWidth + 58, innerHeight / 2, COLORS.gray);

  const caseLine = d3.line()
    .x((d) => x(d.date))
    .y((d) => yCases(d.avgCases))
    .curve(d3.curveMonotoneX);

  const deathLine = d3.line()
    .x((d) => x(d.date))
    .y((d) => yDeaths(d.avgDeaths))
    .curve(d3.curveMonotoneX);

  g.append("path")
    .datum(dataset.national)
    .attr("fill", "none")
    .attr("stroke", COLORS.teal)
    .attr("stroke-width", 3)
    .attr("d", caseLine);

  g.append("path")
    .datum(dataset.national)
    .attr("fill", "none")
    .attr("stroke", COLORS.rust)
    .attr("stroke-width", 3)
    .attr("d", deathLine);

  drawLegend(g, [
    { label: "Cases", color: COLORS.teal },
    { label: "Deaths", color: COLORS.rust }
  ], innerWidth - 210, -88);

  drawAnnotation(g, {
    x: x(dataset.peakAvgCases.date),
    y: yCases(dataset.peakAvgCases.avgCases),
    labelX: 620,
    labelY: -48,
    color: COLORS.teal,
    title: "Omicron case spike",
    body: `${formatShort(dataset.peakAvgCases.avgCases)} average new cases on ${formatMonthDay(dataset.peakAvgCases.date)}.`,
    width: 190
  });

  drawAnnotation(g, {
    x: x(dataset.peakAvgDeaths.date),
    y: yDeaths(dataset.peakAvgDeaths.avgDeaths),
    labelX: 360,
    labelY: -48,
    color: COLORS.rust,
    title: "Deaths peaked earlier",
    body: `${formatShort(dataset.peakAvgDeaths.avgDeaths)} average deaths on ${formatMonthDay(dataset.peakAvgDeaths.date)}.`,
    width: 190
  });

  const focus = g.append("g").attr("class", "focus").style("display", "none");
  focus.append("line")
    .attr("y1", 0)
    .attr("y2", innerHeight)
    .attr("stroke", "#6d7881")
    .attr("stroke-width", 1)
    .attr("stroke-dasharray", "4 4");
  focus.append("circle").attr("class", "case-focus").attr("r", 5).attr("fill", COLORS.teal).attr("stroke", "#fff").attr("stroke-width", 2);
  focus.append("circle").attr("class", "death-focus").attr("r", 5).attr("fill", COLORS.rust).attr("stroke", "#fff").attr("stroke-width", 2);

  const bisect = d3.bisector((d) => d.date).center;
  const updateTimelineFocus = (event) => {
    const [mx] = d3.pointer(event);
    const index = Math.max(0, Math.min(dataset.national.length - 1, bisect(dataset.national, x.invert(mx))));
    const d = dataset.national[index];
    const px = x(d.date);
    focus.style("display", null);
    focus.attr("transform", `translate(${px},0)`);
    focus.select(".case-focus").attr("cy", yCases(d.avgCases));
    focus.select(".death-focus").attr("cy", yDeaths(d.avgDeaths));
    showTooltip(event, `
      <strong>${formatDate(d.date)}</strong>
      Cases avg: ${formatComma(Math.round(d.avgCases))}<br>
      Deaths avg: ${formatComma(Math.round(d.avgDeaths))}<br>
      Cumulative cases: ${formatComma(d.cases)}<br>
      Cumulative deaths: ${formatComma(d.deaths)}
    `);
  };

  g.append("rect")
    .attr("fill", "transparent")
    .attr("width", innerWidth)
    .attr("height", innerHeight)
    .on("mouseenter", () => focus.style("display", null))
    .on("mouseleave", () => {
      focus.style("display", "none");
      hideTooltip();
    })
    .on("mousemove", updateTimelineFocus)
    .on("click", updateTimelineFocus);
}

function renderStateRanking(width, height) {
  const margin = { top: 50, right: 330, bottom: 58, left: 170 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

  const ranked = [...dataset.finalStates]
    .filter((d) => d.cases > 0)
    .sort((a, b) => d3.descending(metricValue(a), metricValue(b)))
    .map((d, index) => ({ ...d, rank: index + 1 }));

  let visible = ranked.slice(0, 14);
  const selected = ranked.find((d) => d.state === params.selectedState);
  if (selected && !visible.some((d) => d.state === selected.state)) {
    visible = [...visible.slice(0, 13), { ...selected, selectedOutsideTop: true }];
  }

  const x = d3.scaleLinear()
    .domain([0, d3.max(visible, metricValue) * 1.12])
    .nice()
    .range([0, innerWidth]);

  const y = d3.scaleBand()
    .domain(visible.map((d) => d.state))
    .range([0, innerHeight])
    .padding(0.22);

  drawGrid(g, innerWidth, innerHeight, x, "x");
  drawChartTitle(g, `${shortMetricLabel(params.metric)} by state or territory`, 0, -22);

  const axisFormat = params.metric === "cfr" ? formatPct : (d) => formatShort(d);
  g.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${innerHeight})`)
    .call(d3.axisBottom(x).ticks(6).tickFormat(axisFormat).tickSizeOuter(0));

  g.append("g")
    .attr("class", "axis")
    .call(d3.axisLeft(y).tickSizeOuter(0));

  const maxMetric = d3.max(visible, metricValue);
  const colorScale = d3.scaleLinear()
    .domain([0, maxMetric])
    .range(params.metric === "cfr" ? [COLORS.gold, COLORS.rust] : [COLORS.paleTeal, COLORS.blue]);

  const bars = g.selectAll(".bar-row")
    .data(visible, (d) => d.state)
    .join("g")
    .attr("class", "bar-row")
    .attr("transform", (d) => `translate(0,${y(d.state)})`);

  bars.append("rect")
    .attr("height", y.bandwidth())
    .attr("width", (d) => x(metricValue(d)))
    .attr("fill", (d) => d.state === params.selectedState ? COLORS.blue : colorScale(metricValue(d)))
    .attr("stroke", (d) => d.selectedOutsideTop ? COLORS.rust : "none")
    .attr("stroke-width", 2)
    .on("mouseenter", (event, d) => showStateTooltip(event, d))
    .on("mousemove", (event, d) => showStateTooltip(event, d))
    .on("click", (event, d) => {
      params.selectedState = d.state;
      d3.select("#stateSelect").property("value", params.selectedState);
      render();
    })
    .on("mouseleave", hideTooltip);

  bars.append("text")
    .attr("class", "bar-rank")
    .attr("x", -154)
    .attr("y", y.bandwidth() / 2 + 4)
    .text((d) => `#${d.rank}`);

  bars.append("text")
    .attr("x", (d) => x(metricValue(d)) + 8)
    .attr("y", y.bandwidth() / 2 + 4)
    .attr("fill", "#43505a")
    .attr("font-size", 12)
    .attr("font-weight", 800)
    .text((d) => formatMetric(d, params.metric));

  const leader = visible[0];
  drawAnnotation(g, {
    x: x(metricValue(leader)),
    y: y(leader.state) + y.bandwidth() / 2,
    labelX: innerWidth + 90,
    labelY: 58,
    color: params.metric === "cfr" ? COLORS.rust : COLORS.blue,
    title: `${leader.state} ranks first`,
    body: `Ranked by ${metricLabel(params.metric).toLowerCase()}: ${formatMetric(leader, params.metric)}.`,
    width: 168
  });

  if (selected && selected.state !== leader.state) {
    const visibleSelected = visible.find((d) => d.state === selected.state);
    if (visibleSelected) {
      const selectedLabelY = Math.max(150, Math.min(innerHeight - 75, y(visibleSelected.state) + y.bandwidth() / 2 - 18));
      drawAnnotation(g, {
        x: x(metricValue(visibleSelected)),
        y: y(visibleSelected.state) + y.bandwidth() / 2,
        labelX: innerWidth + 90,
        labelY: selectedLabelY,
        color: COLORS.blue,
        title: `${selected.state} in focus`,
        body: `Overall rank #${selected.rank} for this metric.`,
        width: 168
      });
    }
  }
}

function renderFatalityScatter(width, height) {
  const margin = { top: 54, right: 260, bottom: 72, left: 86 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const g = svg.append("g")
    .attr("class", "scatter-plot")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  const points = dataset.finalStates.filter((d) => d.cases > 0 && d.cfr >= 0);
  const selected = points.find((d) => d.state === params.selectedState) || points[0];

  const xBase = d3.scaleLog()
    .domain([
      Math.max(1, d3.min(points, (d) => d.cases) * 0.75),
      d3.max(points, (d) => d.cases) * 1.25
    ])
    .range([0, innerWidth])
    .nice();

  const yBase = d3.scaleLinear()
    .domain([0, d3.max(points, (d) => d.cfr) * 1.15])
    .nice()
    .range([innerHeight, 0]);

  const r = d3.scaleSqrt()
    .domain(d3.extent(points, (d) => d.deaths))
    .range([4, 13]);

  drawChartTitle(g, "Cases vs. case fatality ratio", 0, -24);

  const clipId = `scatter-clip-${Date.now()}`;
  svg.append("defs")
    .append("clipPath")
    .attr("id", clipId)
    .append("rect")
    .attr("x", 0)
    .attr("y", 0)
    .attr("width", innerWidth)
    .attr("height", innerHeight);

  const gridGroup = g.append("g")
    .attr("class", "grid");

  const xAxisGroup = g.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${innerHeight})`);

  const yAxisGroup = g.append("g")
    .attr("class", "axis");

  addAxisLabel(g, "Cumulative confirmed cases, log scale", innerWidth / 2 - 115, innerHeight + 48, COLORS.gray);
  addVerticalAxisLabel(g, "Case fatality ratio", -66, innerHeight / 2);

  const nationalLine = g.append("line")
    .attr("x1", 0)
    .attr("x2", innerWidth)
    .attr("stroke", COLORS.gold)
    .attr("stroke-width", 2)
    .attr("stroke-dasharray", "6 5");

  const nationalLabel = g.append("text")
    .attr("x", innerWidth - 188)
    .attr("fill", COLORS.gold)
    .attr("font-size", 12)
    .attr("font-weight", 800)
    .text(`U.S. average CFR ${formatPct(dataset.nationalCfr)}`);

  const topNames = new Set(dataset.topCfrStates.map((d) => d.state));
  let currentX = params.scatterZoom.rescaleX(xBase);
  let currentY = params.scatterZoom.rescaleY(yBase);

  const plotGroup = g.append("g")
    .attr("clip-path", `url(#${clipId})`);

  const pointSelection = plotGroup.selectAll(".state-point")
    .data(points, (d) => d.state)
    .join("circle")
    .attr("class", "state-point")
    .attr("cx", (d) => currentX(d.cases))
    .attr("cy", (d) => currentY(d.cfr))
    .attr("r", (d) => d.state === selected.state ? r(d.deaths) + 4 : r(d.deaths))
    .attr("fill", (d) => {
      if (d.state === selected.state) return COLORS.blue;
      if (topNames.has(d.state)) return COLORS.rust;
      return "#9eb0ba";
    })
    .attr("fill-opacity", (d) => d.state === selected.state ? 0.95 : 0.66)
    .attr("stroke", "#ffffff")
    .attr("stroke-width", 1.5)
    .on("mouseenter", (event, d) => showStateTooltip(event, d))
    .on("mousemove", (event, d) => showStateTooltip(event, d))
    .on("click", (event, d) => {
      params.selectedState = d.state;
      d3.select("#stateSelect").property("value", params.selectedState);
      render();
    })
    .on("mouseleave", hideTooltip);

  const labelData = uniqueByState([selected, dataset.topCfrStates[0]]);
  const labelSelection = plotGroup.selectAll(".point-label")
    .data(labelData, (d) => d.state)
    .join("text")
    .attr("class", "point-label")
    .text((d) => d.state);

  const selectedAnnotation = drawAnnotation(g, {
    x: 0,
    y: 0,
    labelX: innerWidth + 28,
    labelY: 120,
    color: COLORS.blue,
    title: `${selected.state} selected`,
    body: `${formatShort(selected.cases)} cases, ${formatShort(selected.deaths)} deaths, CFR ${formatPct(selected.cfr)}.`,
    width: 190
  });

  const zoomSurface = g.append("rect")
    .attr("class", "zoom-surface")
    .attr("x", 0)
    .attr("y", 0)
    .attr("width", innerWidth)
    .attr("height", innerHeight)
    .attr("fill", "transparent")
    .style("pointer-events", "all");

  let didDrag = false;
  zoomSurface.node().addEventListener("wheel", handleScatterWheel, { passive: false });
  zoomSurface
    .on("mousemove", (event) => {
      const hit = nearestScatterPoint(event, 24);
      if (hit) {
        showStateTooltip(event, hit);
      } else {
        hideTooltip();
      }
    })
    .on("click", (event) => {
      if (didDrag) {
        didDrag = false;
        return;
      }
      const hit = nearestScatterPoint(event, 28);
      if (!hit) return;
      params.selectedState = hit.state;
      d3.select("#stateSelect").property("value", params.selectedState);
      render();
    })
    .on("mouseleave", hideTooltip)
    .call(d3.drag()
      .on("start", () => {
        didDrag = false;
      })
      .on("drag", (event) => {
        if (params.scatterZoom.k <= 1) return;
        didDrag = true;
        setScatterTransform(d3.zoomIdentity
          .translate(params.scatterZoom.x + event.dx, params.scatterZoom.y + event.dy)
          .scale(params.scatterZoom.k));
      }));

  applyScatterZoom(params.scatterZoom);

  function handleScatterWheel(event) {
    event.preventDefault();
    event.stopPropagation();
    const pointer = d3.pointer(event, g.node());
    const factor = event.deltaY < 0 ? 1.18 : 0.85;
    setScatterTransform(scaleAroundPoint(params.scatterZoom, factor, pointer[0], pointer[1]));
  }

  function nearestScatterPoint(event, maxDistance) {
    const [mx, my] = d3.pointer(event, g.node());
    let closest = null;
    let closestDistance = Infinity;
    for (const point of points) {
      const dx = currentX(point.cases) - mx;
      const dy = currentY(point.cfr) - my;
      const distance = Math.hypot(dx, dy);
      if (distance < closestDistance) {
        closest = point;
        closestDistance = distance;
      }
    }
    return closestDistance <= maxDistance ? closest : null;
  }

  function setScatterTransform(transform) {
    params.scatterZoom = constrainScatterTransform(transform);
    applyScatterZoom(params.scatterZoom);
  }

  function scaleAroundPoint(transform, factor, px, py) {
    const nextK = Math.max(1, Math.min(16, transform.k * factor));
    if (nextK === 1) return d3.zoomIdentity;
    const ratio = nextK / transform.k;
    const nextX = px - (px - transform.x) * ratio;
    const nextY = py - (py - transform.y) * ratio;
    return d3.zoomIdentity.translate(nextX, nextY).scale(nextK);
  }

  function constrainScatterTransform(transform) {
    const k = Math.max(1, Math.min(16, transform.k));
    if (k === 1) return d3.zoomIdentity;
    const minX = innerWidth * (1 - k);
    const minY = innerHeight * (1 - k);
    const x = Math.min(0, Math.max(minX, transform.x));
    const y = Math.min(0, Math.max(minY, transform.y));
    return d3.zoomIdentity.translate(x, y).scale(k);
  }

  function applyScatterZoom(transform) {
    const x = transform.rescaleX(xBase);
    const y = transform.rescaleY(yBase);
    currentX = x;
    currentY = y;

    gridGroup.call(d3.axisLeft(y).ticks(6).tickSize(-innerWidth).tickFormat(""));
    xAxisGroup.call(d3.axisBottom(x).ticks(6, "~s").tickSizeOuter(0));
    yAxisGroup.call(d3.axisLeft(y).ticks(6).tickFormat(formatPct));

    const nationalY = y(dataset.nationalCfr);
    nationalLine
      .attr("y1", nationalY)
      .attr("y2", nationalY)
      .style("display", nationalY >= 0 && nationalY <= innerHeight ? null : "none");

    nationalLabel
      .attr("y", nationalY - 8)
      .style("display", nationalY >= 10 && nationalY <= innerHeight ? null : "none");

    pointSelection
      .attr("cx", (d) => x(d.cases))
      .attr("cy", (d) => y(d.cfr));

    labelSelection
      .attr("x", (d) => x(d.cases) + 10)
      .attr("y", (d) => y(d.cfr) - 8);

    const selectedX = x(selected.cases);
    const selectedY = y(selected.cfr);
    const labelY = Math.max(90, Math.min(innerHeight - 100, selectedY - 20));

    selectedAnnotation.select(".annotation-connector")
      .attr("x1", selectedX)
      .attr("y1", selectedY)
      .attr("x2", innerWidth + 28)
      .attr("y2", labelY);

    selectedAnnotation.select(".annotation-anchor")
      .attr("cx", selectedX)
      .attr("cy", selectedY);

    selectedAnnotation.select(".annotation-label")
      .attr("transform", `translate(${innerWidth + 28},${labelY})`);

    selectedAnnotation.style("display",
      selectedX >= -20 && selectedX <= innerWidth + 20 && selectedY >= -20 && selectedY <= innerHeight + 20
        ? null
        : "none");
  }
}

function metricValue(d) {
  if (params.metric === "deaths") return d.deaths;
  if (params.metric === "cfr") return d.cfr;
  return d.cases;
}

function metricLabel(metric) {
  if (metric === "deaths") return "Cumulative deaths";
  if (metric === "cfr") return "Case fatality ratio";
  return "Cumulative cases";
}

function shortMetricLabel(metric) {
  if (metric === "deaths") return "Deaths";
  if (metric === "cfr") return "Fatality ratio";
  return "Cases";
}

function formatMetric(d, metric) {
  if (metric === "cfr") return formatPct(d.cfr);
  if (metric === "deaths") return formatComma(d.deaths);
  return formatComma(d.cases);
}

function drawGrid(g, innerWidth, innerHeight, scale, orientation = "y") {
  if (orientation === "x") {
    g.append("g")
      .attr("class", "grid")
      .attr("transform", `translate(0,${innerHeight})`)
      .call(d3.axisBottom(scale).ticks(6).tickSize(-innerHeight).tickFormat(""));
    return;
  }

  g.append("g")
    .attr("class", "grid")
    .call(d3.axisLeft(scale).ticks(6).tickSize(-innerWidth).tickFormat(""));
}

function drawChartTitle(g, text, x, y) {
  g.append("text")
    .attr("class", "chart-title")
    .attr("x", x)
    .attr("y", y)
    .text(text);
}

function addAxisLabel(g, text, x, y, color, anchor = "start") {
  g.append("text")
    .attr("class", "axis-label")
    .attr("x", x)
    .attr("y", y)
    .attr("text-anchor", anchor)
    .style("fill", color)
    .text(text);
}

function addVerticalAxisLabel(g, text, x, y, color = COLORS.gray) {
  g.append("text")
    .attr("class", "axis-label")
    .attr("transform", `translate(${x},${y}) rotate(-90)`)
    .attr("text-anchor", "middle")
    .style("fill", color)
    .text(text);
}

function drawLegend(g, items, x, y) {
  const legend = g.append("g")
    .attr("class", "legend")
    .attr("transform", `translate(${x},${y})`);

  const item = legend.selectAll("g")
    .data(items)
    .join("g")
    .attr("transform", (d, i) => `translate(${i * 96},0)`);

  item.append("line")
    .attr("x1", 0)
    .attr("x2", 28)
    .attr("y1", 0)
    .attr("y2", 0)
    .attr("stroke", (d) => d.color)
    .attr("stroke-width", 4);

  item.append("text")
    .attr("x", 36)
    .attr("y", 4)
    .text((d) => d.label);
}

function drawAnnotation(g, options) {
  const {
    x,
    y,
    dx = 0,
    dy = 0,
    labelX: fixedLabelX,
    labelY: fixedLabelY,
    color,
    title,
    body,
    width = 224
  } = options;

  const group = g.append("g").attr("class", "annotation");
  const labelX = fixedLabelX ?? x + dx;
  const labelY = fixedLabelY ?? y + dy;

  group.append("line")
    .attr("class", "annotation-connector")
    .attr("x1", x)
    .attr("y1", y)
    .attr("x2", labelX)
    .attr("y2", labelY)
    .attr("stroke", color);

  group.append("circle")
    .attr("class", "annotation-anchor")
    .attr("cx", x)
    .attr("cy", y)
    .attr("r", 6)
    .attr("fill", color);

  const label = group.append("g")
    .attr("class", "annotation-label")
    .attr("transform", `translate(${labelX},${labelY})`);

  label.append("text")
    .attr("class", "annotation-title")
    .attr("x", 0)
    .attr("y", 0)
    .text(title);

  label.append("text")
    .attr("class", "annotation-body")
    .attr("x", 0)
    .attr("y", 20)
    .text(body)
    .call(wrapText, width);

  const bbox = label.node().getBBox();
  label.insert("rect", ":first-child")
    .attr("class", "annotation-bg")
    .attr("x", bbox.x - 9)
    .attr("y", bbox.y - 8)
    .attr("width", bbox.width + 18)
    .attr("height", bbox.height + 15);

  return group;
}

function wrapText(selection, width) {
  selection.each(function () {
    const text = d3.select(this);
    const words = text.text().split(/\s+/).reverse();
    const lineHeight = 14;
    const x = +text.attr("x");
    const y = +text.attr("y");
    let line = [];
    let lineNumber = 0;
    let word = words.pop();
    let tspan = text.text(null)
      .append("tspan")
      .attr("x", x)
      .attr("y", y);

    while (word) {
      line.push(word);
      tspan.text(line.join(" "));
      if (tspan.node().getComputedTextLength() > width && line.length > 1) {
        line.pop();
        tspan.text(line.join(" "));
        line = [word];
        tspan = text.append("tspan")
          .attr("x", x)
          .attr("y", y)
          .attr("dy", `${++lineNumber * lineHeight}px`)
          .text(word);
      }
      word = words.pop();
    }
  });
}

function uniqueByState(values) {
  const seen = new Set();
  return values.filter((d) => {
    if (!d || seen.has(d.state)) return false;
    seen.add(d.state);
    return true;
  });
}

function showStateTooltip(event, d) {
  showTooltip(event, `
    <strong>${escapeHtml(d.state)}</strong>
    Cases: ${formatComma(d.cases)}<br>
    Deaths: ${formatComma(d.deaths)}<br>
    Case fatality ratio: ${formatPct(d.cfr)}
  `);
}

function showTooltip(event, html) {
  tooltip
    .html(html)
    .classed("is-visible", true)
    .attr("aria-hidden", "false")
    .style("left", `${event.clientX}px`)
    .style("top", `${event.clientY}px`);
}

function hideTooltip() {
  tooltip
    .classed("is-visible", false)
    .attr("aria-hidden", "true");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
