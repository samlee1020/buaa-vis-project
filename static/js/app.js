/* global d3, html2canvas */

const state = {
  data: null,
  rankType: "job",
  salaryFactor: "experience",
  dimension: "city",
  selectedCode: null,
};

const colors = {
  blue: "#2f6fed",
  teal: "#168a8a",
  orange: "#d9772f",
  purple: "#7665d8",
  rose: "#c95372",
  ink: "#172033",
  muted: "#687386",
  grid: "#e7ebf0",
  darkGrid: "#2b405a",
  cluster: ["#6ea8fe", "#f2a65a", "#65c4b1", "#b59af0", "#e8819a"],
};

const number = d3.format(",");
const decimal = d3.format(".1f");
const percent = d3.format(".1%");
const compact = d3.format(".3~s");

const tooltip = d3.select("#tooltip");

function showTooltip(event, title, rows) {
  tooltip
    .html(
      `<strong>${title}</strong>${rows
        .map(
          ([label, value]) =>
            `<div class="tooltip-row"><span>${label}</span><span>${value}</span></div>`,
        )
        .join("")}`,
    )
    .classed("is-visible", true);
  moveTooltip(event);
}

function moveTooltip(event) {
  const box = tooltip.node().getBoundingClientRect();
  const x = Math.min(event.clientX + 14, window.innerWidth - box.width - 12);
  const y = Math.min(event.clientY + 14, window.innerHeight - box.height - 12);
  tooltip.style("left", `${Math.max(12, x)}px`).style("top", `${Math.max(12, y)}px`);
}

function hideTooltip() {
  tooltip.classed("is-visible", false);
}

function chartFrame(selector, height, margin) {
  const container = d3.select(selector);
  container.selectAll("*").remove();
  const width = Math.max(container.node().clientWidth, 320);
  const svg = container
    .append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("aria-hidden", "true");
  return {
    container,
    svg,
    width,
    height,
    margin,
    innerWidth: width - margin.left - margin.right,
    innerHeight: height - margin.top - margin.bottom,
    plot: svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`),
  };
}

function renderMetrics() {
  const overview = state.data.overview;
  const metrics = [
    ["招聘记录", number(overview.rows)],
    ["职位代码", number(overview.jobs)],
    ["企业代码", number(overview.companies)],
    ["城市 / 行业", `${number(overview.cities)} / ${number(overview.industries)}`],
    ["薪资有效率", percent(overview.salary_coverage)],
    ["月薪中位数", `${decimal(overview.salary_median)}K`],
  ];
  d3.select("#metric-grid")
    .selectAll(".metric")
    .data(metrics)
    .join("div")
    .attr("class", "metric")
    .html(
      ([label, value]) =>
        `<span class="metric-value">${value}</span><span class="metric-label">${label}</span>`,
    );
}

function renderRankChart() {
  const data = state.data.rank_curves[state.rankType];
  const frame = chartFrame("#rank-chart", 310, {
    top: 16,
    right: 18,
    bottom: 44,
    left: 55,
  });
  const x = d3
    .scaleLog()
    .domain([1, d3.max(data, (d) => d.rank)])
    .range([0, frame.innerWidth]);
  const y = d3
    .scaleLog()
    .domain([1, d3.max(data, (d) => d.count)])
    .nice()
    .range([frame.innerHeight, 0]);

  frame.plot
    .append("g")
    .attr("class", "grid")
    .call(d3.axisLeft(y).ticks(5, "~s").tickSize(-frame.innerWidth).tickFormat(""));
  frame.plot
    .append("path")
    .datum(data)
    .attr("fill", "none")
    .attr("stroke", colors.blue)
    .attr("stroke-width", 2.2)
    .attr(
      "d",
      d3
        .line()
        .x((d) => x(d.rank))
        .y((d) => y(d.count))
        .curve(d3.curveMonotoneX),
    );
  frame.plot
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(d3.axisBottom(x).ticks(6, "~s"));
  frame.plot.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5, "~s"));
  frame.svg
    .append("text")
    .attr("class", "chart-label")
    .attr("x", frame.margin.left + frame.innerWidth / 2)
    .attr("y", frame.height - 6)
    .attr("text-anchor", "middle")
    .text("类别排名");
  frame.svg
    .append("text")
    .attr("class", "chart-label")
    .attr("transform", `translate(14,${frame.margin.top + frame.innerHeight / 2}) rotate(-90)`)
    .attr("text-anchor", "middle")
    .text("招聘记录数");

  const o = state.data.overview;
  const text =
    state.rankType === "job"
      ? `${percent(o.job_singleton_share)} 的职位代码只出现一次；头部 1% 职位贡献 ${percent(o.top_1pct_job_share)} 的招聘记录。`
      : `${percent(o.company_singleton_share)} 的企业代码只出现一次，企业招聘同样呈现显著长尾。`;
  d3.select("#rank-insight").text(text);
}

function renderSalaryHistogram() {
  const histogram = state.data.salary.histogram;
  const data = histogram.bins;
  const frame = chartFrame("#salary-histogram", 310, {
    top: 16,
    right: 18,
    bottom: 44,
    left: 55,
  });
  const x = d3
    .scaleLinear()
    .domain([0, histogram.display_max])
    .range([0, frame.innerWidth]);
  const y = d3
    .scaleLinear()
    .domain([0, d3.max(data, (d) => d.count)])
    .nice()
    .range([frame.innerHeight, 0]);

  frame.plot
    .append("g")
    .attr("class", "grid")
    .call(d3.axisLeft(y).ticks(5).tickSize(-frame.innerWidth).tickFormat(""));
  frame.plot
    .selectAll("rect")
    .data(data)
    .join("rect")
    .attr("x", (d) => x(d.x0) + 0.5)
    .attr("y", (d) => y(d.count))
    .attr("width", (d) => Math.max(1, x(d.x1) - x(d.x0) - 1))
    .attr("height", (d) => frame.innerHeight - y(d.count))
    .attr("fill", colors.teal)
    .attr("opacity", 0.85)
    .on("mouseenter", (event, d) =>
      showTooltip(event, "月薪区间", [
        ["范围", `${decimal(d.x0)}–${decimal(d.x1)}K`],
        ["记录数", number(d.count)],
      ]),
    )
    .on("mousemove", moveTooltip)
    .on("mouseleave", hideTooltip);
  frame.plot
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(d3.axisBottom(x).ticks(6));
  frame.plot
    .append("g")
    .attr("class", "axis")
    .call(d3.axisLeft(y).ticks(5).tickFormat(compact));
  frame.svg
    .append("text")
    .attr("class", "chart-label")
    .attr("x", frame.margin.left + frame.innerWidth / 2)
    .attr("y", frame.height - 6)
    .attr("text-anchor", "middle")
    .text("标准化月薪（千元）");

  const o = state.data.overview;
  d3.select("#salary-insight").text(
    `中间 50% 的月薪约位于 ${decimal(o.salary_q1)}K–${decimal(o.salary_q3)}K；图外还有 ${number(histogram.overflow)} 条高于 99% 分位的记录。`,
  );
}

function renderFactorChart() {
  const data = state.data.salary[state.salaryFactor]
    .filter((d) => d.n >= 20 && d.median !== null)
    .slice(0, 12);
  const height = Math.max(350, data.length * 34 + 70);
  const frame = chartFrame("#factor-chart", height, {
    top: 14,
    right: 28,
    bottom: 44,
    left: 72,
  });
  const max = d3.max(data, (d) => d.q3) * 1.08;
  const x = d3.scaleLinear().domain([0, max]).nice().range([0, frame.innerWidth]);
  const y = d3
    .scaleBand()
    .domain(data.map((d) => d.code))
    .range([0, frame.innerHeight])
    .padding(0.38);

  frame.plot
    .append("g")
    .attr("class", "grid")
    .call(d3.axisBottom(x).ticks(7).tickSize(frame.innerHeight).tickFormat(""))
    .selectAll("line")
    .attr("transform", `translate(0,${-frame.innerHeight})`);
  frame.plot
    .selectAll(".iqr-line")
    .data(data)
    .join("line")
    .attr("x1", (d) => x(d.q1))
    .attr("x2", (d) => x(d.q3))
    .attr("y1", (d) => y(d.code) + y.bandwidth() / 2)
    .attr("y2", (d) => y(d.code) + y.bandwidth() / 2)
    .attr("stroke", "#9bb7ea")
    .attr("stroke-width", 8)
    .attr("stroke-linecap", "round");
  frame.plot
    .selectAll(".median-dot")
    .data(data)
    .join("circle")
    .attr("cx", (d) => x(d.median))
    .attr("cy", (d) => y(d.code) + y.bandwidth() / 2)
    .attr("r", 5.5)
    .attr("fill", colors.blue)
    .attr("stroke", "white")
    .attr("stroke-width", 1.5)
    .on("mouseenter", (event, d) =>
      showTooltip(event, d.code, [
        ["样本量", number(d.n)],
        ["Q1", `${decimal(d.q1)}K`],
        ["中位数", `${decimal(d.median)}K`],
        ["Q3", `${decimal(d.q3)}K`],
      ]),
    )
    .on("mousemove", moveTooltip)
    .on("mouseleave", hideTooltip);
  frame.plot
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(d3.axisBottom(x).ticks(7));
  frame.plot.append("g").attr("class", "axis").call(d3.axisLeft(y));
  frame.svg
    .append("text")
    .attr("class", "chart-label")
    .attr("x", frame.margin.left + frame.innerWidth / 2)
    .attr("y", frame.height - 5)
    .attr("text-anchor", "middle")
    .text("标准化月薪（千元/月）");
}

function renderSalaryHeatmap() {
  const cross = state.data.salary.cross;
  if (!cross) return;
  const { experiences, educations, matrix } = cross;
  const frame = chartFrame("#heatmap-chart", 280, {
    top: 18, right: 18, bottom: 44, left: 64,
  });
  const x = d3.scaleBand()
    .domain(educations)
    .range([0, frame.innerWidth])
    .padding(0.05);
  const y = d3.scaleBand()
    .domain(experiences)
    .range([0, frame.innerHeight])
    .padding(0.05);
  const color = d3.scaleSequentialLog()
    .domain(d3.extent(matrix.flat()))
    .interpolator(d3.interpolateYlGnBu);

  frame.plot.selectAll("rect")
    .data(matrix.flatMap((row, i) => row.map((value, j) => ({ value, x: educations[j], y: experiences[i] }))))
    .join("rect")
    .attr("x", d => x(d.x))
    .attr("y", d => y(d.y))
    .attr("width", x.bandwidth())
    .attr("height", y.bandwidth())
    .attr("fill", d => color(d.value))
    .append("title")
    .text(d => `${d.y} × ${d.x} : ${d.value.toFixed(0)}K`);

  frame.plot.selectAll(".heatmap-text")
    .data(matrix.flatMap((row, i) => row.map((value, j) => ({ value, x: educations[j], y: experiences[i] }))))
    .join("text")
    .attr("x", d => x(d.x) + x.bandwidth() / 2)
    .attr("y", d => y(d.y) + y.bandwidth() / 2)
    .attr("text-anchor", "middle")
    .attr("dominant-baseline", "middle")
    .style("font-size", "10px")
    .style("fill", d => d.value > 20 ? "white" : "black")
    .text(d => d.value.toFixed(0));

  frame.plot.append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(d3.axisBottom(x));
  frame.plot.append("g")
    .attr("class", "axis")
    .call(d3.axisLeft(y));
}

function currentDimension() {
  return state.data.dimensions[state.dimension];
}

function selectableProfiles() {
  return currentDimension().profiles.filter(
    (d) => d.count >= 50 && d.median_salary !== null && d.cluster !== undefined,
  );
}

function selectProfile(code) {
  state.selectedCode = code;
  updateSelectionStyles();
  renderProfile();
}

function updateSelectionStyles() {
  d3.selectAll("[data-profile-code]")
    .classed("is-selected", function () {
      return this.getAttribute("data-profile-code") === state.selectedCode;
    })
    .attr("stroke", function () {
      return this.getAttribute("data-profile-code") === state.selectedCode
        ? "#ffffff"
        : "rgba(255,255,255,0.45)";
    })
    .attr("stroke-width", function () {
      return this.getAttribute("data-profile-code") === state.selectedCode ? 2.5 : 0.7;
    })
    .attr("opacity", function () {
      return !state.selectedCode ||
        this.getAttribute("data-profile-code") === state.selectedCode
        ? 0.9
        : 0.48;
    });
}

function renderLandscape() {
  const data = selectableProfiles();
  const frame = chartFrame("#landscape-chart", 390, {
    top: 18,
    right: 20,
    bottom: 50,
    left: 62,
  });
  const x = d3
    .scaleLog()
    .domain(d3.extent(data, (d) => d.count))
    .nice()
    .range([0, frame.innerWidth]);
  const y = d3
    .scaleLinear()
    .domain(d3.extent(data, (d) => d.median_salary))
    .nice()
    .range([frame.innerHeight, 0]);
  const radius = d3
    .scaleSqrt()
    .domain(d3.extent(data, (d) => d.job_diversity))
    .range([4, 12]);

  frame.plot
    .append("g")
    .attr("class", "grid")
    .call(d3.axisLeft(y).ticks(5).tickSize(-frame.innerWidth).tickFormat(""));
  frame.plot
    .selectAll("circle")
    .data(data)
    .join("circle")
    .attr("data-profile-code", (d) => d.code)
    .attr("cx", (d) => x(d.count))
    .attr("cy", (d) => y(d.median_salary))
    .attr("r", (d) => radius(d.job_diversity))
    .attr("fill", (d) => colors.cluster[d.cluster % colors.cluster.length])
    .attr("stroke", "rgba(255,255,255,0.45)")
    .attr("stroke-width", 0.7)
    .attr("opacity", 0.8)
    .style("cursor", "pointer")
    .on("mouseenter", (event, d) =>
      showTooltip(event, d.code, [
        ["招聘量", number(d.count)],
        ["月薪中位数", `${decimal(d.median_salary)}K`],
        ["职位多样性", decimal(d.job_diversity)],
        ["聚类", `第 ${d.cluster + 1} 类`],
      ]),
    )
    .on("mousemove", moveTooltip)
    .on("mouseleave", hideTooltip)
    .on("click", (_, d) => selectProfile(d.code));
  frame.plot
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(d3.axisBottom(x).ticks(6, "~s"));
  frame.plot
    .append("g")
    .attr("class", "axis")
    .call(d3.axisLeft(y).ticks(5));
  frame.svg
    .append("text")
    .attr("class", "chart-label")
    .attr("x", frame.margin.left + frame.innerWidth / 2)
    .attr("y", frame.height - 7)
    .attr("text-anchor", "middle")
    .text("招聘记录数（对数坐标）");
  frame.svg
    .append("text")
    .attr("class", "chart-label")
    .attr("transform", `translate(15,${frame.margin.top + frame.innerHeight / 2}) rotate(-90)`)
    .attr("text-anchor", "middle")
    .text("月薪中位数（K）");
}

function renderClusterChart() {
  const data = selectableProfiles();
  const frame = chartFrame("#cluster-chart", 390, {
    top: 18,
    right: 20,
    bottom: 50,
    left: 54,
  });
  const xExtent = d3.extent(data, (d) => d.pca_x);
  const yExtent = d3.extent(data, (d) => d.pca_y);
  const x = d3.scaleLinear().domain(xExtent).nice().range([0, frame.innerWidth]);
  const y = d3.scaleLinear().domain(yExtent).nice().range([frame.innerHeight, 0]);

  frame.plot
    .append("line")
    .attr("x1", x(0))
    .attr("x2", x(0))
    .attr("y1", 0)
    .attr("y2", frame.innerHeight)
    .attr("stroke", colors.darkGrid);
  frame.plot
    .append("line")
    .attr("x1", 0)
    .attr("x2", frame.innerWidth)
    .attr("y1", y(0))
    .attr("y2", y(0))
    .attr("stroke", colors.darkGrid);
  frame.plot
    .selectAll("circle")
    .data(data)
    .join("circle")
    .attr("data-profile-code", (d) => d.code)
    .attr("cx", (d) => x(d.pca_x))
    .attr("cy", (d) => y(d.pca_y))
    .attr("r", 5)
    .attr("fill", (d) => colors.cluster[d.cluster % colors.cluster.length])
    .attr("stroke", "rgba(255,255,255,0.45)")
    .attr("stroke-width", 0.7)
    .attr("opacity", 0.8)
    .style("cursor", "pointer")
    .on("mouseenter", (event, d) =>
      showTooltip(event, d.code, [
        ["聚类", `第 ${d.cluster + 1} 类`],
        ["招聘量", number(d.count)],
        ["月薪中位数", `${decimal(d.median_salary)}K`],
        ["职位数", number(d.unique_jobs)],
      ]),
    )
    .on("mousemove", moveTooltip)
    .on("mouseleave", hideTooltip)
    .on("click", (_, d) => selectProfile(d.code));
  frame.plot
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(d3.axisBottom(x).ticks(5));
  frame.plot.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5));
  frame.svg
    .append("text")
    .attr("class", "chart-label")
    .attr("x", frame.margin.left + frame.innerWidth / 2)
    .attr("y", frame.height - 7)
    .attr("text-anchor", "middle")
    .text("第一主成分");

  // 聚类统计摘要
  const clustersMap = d3.group(data, d => d.cluster);
  let summaryHtml = '<strong>聚类特征：</strong><ul style="margin-top: 8px; margin-bottom: 0; padding-left: 18px;">';
  for (const [cluster, items] of clustersMap) {
    const avgSalary = d3.mean(items, d => d.median_salary).toFixed(0);
    const avgCount = d3.mean(items, d => d.count).toFixed(0);
    const avgDiv = d3.mean(items, d => d.job_diversity).toFixed(2);
    summaryHtml += `<li><strong>第 ${cluster+1} 类</strong>：平均薪资 ${avgSalary}K，平均招聘量 ${avgCount}，职位多样性 ${avgDiv}</li>`;
  }
  summaryHtml += '</ul>';
  d3.select("#cluster-summary").html(summaryHtml);

  updateSelectionStyles();
}

function percentileRank(values, value) {
  const sorted = values.filter((d) => d !== null).sort(d3.ascending);
  return d3.bisectRight(sorted, value) / sorted.length;
}

function renderProfile() {
  const dimension = currentDimension();
  const profiles = selectableProfiles();
  let profile = profiles.find((d) => d.code === state.selectedCode);
  if (!profile) {
    profile = profiles.slice().sort((a, b) => b.count - a.count)[0];
    state.selectedCode = profile?.code || null;
  }
  if (!profile) return;

  d3.select("#profile-title").text(`${dimension.label} · ${profile.code}`);
  const stats = [
    ["招聘量", number(profile.count)],
    ["月薪中位数", `${decimal(profile.median_salary)}K`],
    ["薪资四分位距", `${decimal(profile.salary_iqr)}K`],
    ["职位代码数", number(profile.unique_jobs)],
    ["所属聚类", `第 ${profile.cluster + 1} 类`],
  ];
  d3.select("#profile-summary")
    .selectAll(".profile-stat")
    .data(stats)
    .join("div")
    .attr("class", "profile-stat")
    .html(([label, value]) => `<strong>${value}</strong><span>${label}</span>`);

  const metricRows = [
    ["招聘规模", "count"],
    ["月薪水平", "median_salary"],
    ["薪资差异", "salary_iqr"],
    ["职位数量", "unique_jobs"],
    ["职位多样性", "job_diversity"],
  ].map(([label, key]) => ({
    label,
    value: percentileRank(
      profiles.map((d) => d[key]),
      profile[key],
    ),
  }));
  renderProfileMetrics(metricRows);
  renderComposition(profile);
  updateSelectionStyles();
}

function renderProfileMetrics(data) {
  const frame = chartFrame("#profile-metrics", 255, {
    top: 14,
    right: 22,
    bottom: 38,
    left: 82,
  });
  const x = d3.scaleLinear().domain([0, 1]).range([0, frame.innerWidth]);
  const y = d3
    .scaleBand()
    .domain(data.map((d) => d.label))
    .range([0, frame.innerHeight])
    .padding(0.45);
  frame.plot
    .selectAll(".metric-track")
    .data(data)
    .join("line")
    .attr("x1", 0)
    .attr("x2", frame.innerWidth)
    .attr("y1", (d) => y(d.label) + y.bandwidth() / 2)
    .attr("y2", (d) => y(d.label) + y.bandwidth() / 2)
    .attr("stroke", "#31445c")
    .attr("stroke-width", 3);
  frame.plot
    .selectAll("circle")
    .data(data)
    .join("circle")
    .attr("cx", (d) => x(d.value))
    .attr("cy", (d) => y(d.label) + y.bandwidth() / 2)
    .attr("r", 6)
    .attr("fill", "#6ea8fe");
  frame.plot
    .selectAll(".percent-text")
    .data(data)
    .join("text")
    .attr("class", "chart-label")
    .attr("x", (d) => Math.min(frame.innerWidth - 2, x(d.value) + 10))
    .attr("y", (d) => y(d.label) + y.bandwidth() / 2 + 4)
    .attr("text-anchor", (d) => (d.value > 0.9 ? "end" : "start"))
    .text((d) => `${Math.round(d.value * 100)}%`);
  frame.plot.append("g").attr("class", "axis").call(d3.axisLeft(y).tickSize(0));
  frame.plot
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format(".0%")));
}

function renderComposition(profile) {
  const groups = [
    {
      name: "经验",
      color: colors.orange,
      items: profile.experience.slice(0, 6),
    },
    {
      name: "学历",
      color: colors.purple,
      items: profile.education.slice(0, 6),
    },
  ];
  const rows = groups.flatMap((group) =>
    group.items.map((item) => ({
      group: group.name,
      color: group.color,
      code: item.code,
      share: item.share,
    })),
  );
  const frame = chartFrame("#profile-composition", 275, {
    top: 18,
    right: 22,
    bottom: 40,
    left: 74,
  });
  const x = d3
    .scaleBand()
    .domain(rows.map((d) => `${d.group}-${d.code}`))
    .range([0, frame.innerWidth])
    .padding(0.25);
  const y = d3
    .scaleLinear()
    .domain([0, d3.max(rows, (d) => d.share) * 1.12])
    .nice()
    .range([frame.innerHeight, 0]);
  frame.plot
    .selectAll("rect")
    .data(rows)
    .join("rect")
    .attr("x", (d) => x(`${d.group}-${d.code}`))
    .attr("y", (d) => y(d.share))
    .attr("width", x.bandwidth())
    .attr("height", (d) => frame.innerHeight - y(d.share))
    .attr("fill", (d) => d.color)
    .attr("rx", 2)
    .on("mouseenter", (event, d) =>
      showTooltip(event, `${d.group}代码 ${d.code}`, [["占比", percent(d.share)]]),
    )
    .on("mousemove", moveTooltip)
    .on("mouseleave", hideTooltip);
  frame.plot
    .append("g")
    .attr("class", "axis")
    .attr("transform", `translate(0,${frame.innerHeight})`)
    .call(
      d3
        .axisBottom(x)
        .tickFormat((key) => key.split("-").slice(1).join("-"))
        .tickSize(0),
    )
    .selectAll("text")
    .attr("transform", "rotate(-35)")
    .attr("text-anchor", "end");
  frame.plot
    .append("g")
    .attr("class", "axis")
    .call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(".0%")));
  const legend = frame.svg.append("g").attr("transform", `translate(${frame.margin.left},6)`);
  groups.forEach((group, index) => {
    const item = legend.append("g").attr("transform", `translate(${index * 72},0)`);
    item.append("rect").attr("width", 10).attr("height", 10).attr("fill", group.color);
    item
      .append("text")
      .attr("class", "chart-label")
      .attr("x", 15)
      .attr("y", 9)
      .text(group.name);
  });
}

function renderFindings() {
  const overview = state.data.overview;
  const city = state.data.dimensions.city.profiles
    .filter((d) => d.count >= 50 && d.median_salary !== null)
    .sort((a, b) => b.count - a.count);
  const highestSalary = city.slice().sort((a, b) => b.median_salary - a.median_salary)[0];
  const mostDiverse = city.slice().sort((a, b) => b.job_diversity - a.job_diversity)[0];
  const findings = [
    {
      label: "市场集中度",
      title: "职位供给呈显著长尾分布",
      text: `${percent(overview.job_singleton_share)} 的职位代码仅出现一次，头部 1% 职位贡献 ${percent(overview.top_1pct_job_share)} 的招聘记录，招聘需求明显集中于少数高频职位。`,
    },
    {
      label: "薪资分布",
      title: "薪资水平存在较大的区间差异",
      text: `标准化月薪中位数为 ${decimal(overview.salary_median)}K，四分位区间为 ${decimal(overview.salary_q1)}K–${decimal(overview.salary_q3)}K。分布右侧存在少量高薪记录，因此采用中位数描述典型水平。`,
    },
    {
      label: "群体异质性",
      title: "高薪群体与高多样性群体并不重合",
      text: `城市代码 ${highestSalary.code} 的月薪中位数最高，职位多样性最高的城市代码为 ${mostDiverse.code}。招聘规模、薪资水平与职位结构需要分别度量。`,
    },
  ];
  d3.select("#finding-grid")
    .selectAll(".finding")
    .data(findings)
    .join("article")
    .attr("class", "finding")
    .html(
      (d) =>
        `<span class="finding-number">${d.label}</span><strong>${d.title}</strong><p>${d.text}</p>`,
    );
}

function renderMethodNotes() {
  d3.select("#method-notes")
    .selectAll("li")
    .data(state.data.meta.notes)
    .join("li")
    .text((d) => d);
}

function renderDimensionViews() {
  state.selectedCode = null;
  renderLandscape();
  renderClusterChart();
  renderProfile();
}

function bindControls() {
  d3.selectAll("[data-rank]").on("click", function () {
    state.rankType = this.dataset.rank;
    d3.selectAll("[data-rank]").classed("is-active", false);
    d3.select(this).classed("is-active", true);
    renderRankChart();
  });
  d3.select("#salary-factor").on("change", function () {
    state.salaryFactor = this.value;
    renderFactorChart();
  });
  d3.select("#dimension-select").on("change", function () {
    state.dimension = this.value;
    renderDimensionViews();
  });
  d3.select("#clear-selection").on("click", () => {
    state.selectedCode = null;
    renderProfile();
  });

  // 对比控件初始化
  function updateCompareSelects() {
    const dimension = d3.select("#compare-dimension").property("value");
    const profiles = state.data.dimensions[dimension].profiles.filter(d => d.count >= 50);
    const codes = profiles.map(d => d.code);
    d3.select("#compare-a").selectAll("option").data(codes).join("option").attr("value", d => d).text(d => d);
    d3.select("#compare-b").selectAll("option").data(codes).join("option").attr("value", d => d).text(d => d);
    d3.select("#compare-a").property("value", codes[0]);
    d3.select("#compare-b").property("value", codes[Math.min(1, codes.length-1)]);
    renderCompare();
  }

  function renderCompare() {
    const dimension = d3.select("#compare-dimension").property("value");
    const codeA = d3.select("#compare-a").property("value");
    const codeB = d3.select("#compare-b").property("value");
    if (!codeA || !codeB) return;
    const profiles = state.data.dimensions[dimension].profiles;
    const profileA = profiles.find(d => d.code === codeA);
    const profileB = profiles.find(d => d.code === codeB);
    if (!profileA || !profileB) return;
    renderSingleCompare("#compare-a-chart", profileA);
    renderSingleCompare("#compare-b-chart", profileB);
  }

  function renderSingleCompare(selector, profile) {
    const metrics = [
      { label: "招聘量", value: profile.count, max: d3.max(selectableProfiles(), d => d.count) },
      { label: "月薪中位数", value: profile.median_salary, max: d3.max(selectableProfiles(), d => d.median_salary) },
      { label: "职位多样性", value: profile.job_diversity, max: d3.max(selectableProfiles(), d => d.job_diversity) },
    ];
    const frame = chartFrame(selector, 180, { top: 18, right: 18, bottom: 36, left: 70 });
    const x = d3.scaleLinear().domain([0, 1]).range([0, frame.innerWidth]);
    const y = d3.scaleBand().domain(metrics.map(d => d.label)).range([0, frame.innerHeight]).padding(0.3);
    frame.plot.selectAll(".bg-line")
      .data(metrics)
      .join("line")
      .attr("x1", 0)
      .attr("x2", frame.innerWidth)
      .attr("y1", d => y(d.label) + y.bandwidth()/2)
      .attr("y2", d => y(d.label) + y.bandwidth()/2)
      .attr("stroke", "#31445c")
      .attr("stroke-width", 3);
    frame.plot.selectAll(".bar")
      .data(metrics)
      .join("rect")
      .attr("x", 0)
      .attr("y", d => y(d.label))
      .attr("width", d => x(d.value / d.max))
      .attr("height", y.bandwidth())
      .attr("fill", "#6ea8fe")
      .attr("rx", 3);
    frame.plot.append("g").attr("class", "axis").call(d3.axisLeft(y).tickSize(0));
  }

  d3.select("#compare-dimension").on("change", updateCompareSelects);
  d3.select("#compare-a").on("change", renderCompare);
  d3.select("#compare-b").on("change", renderCompare);
  d3.select("#refresh-compare").on("click", renderCompare);
  updateCompareSelects();

  d3.select("#export-btn").on("click", async function () {
    const button = this;
    const originalLabel = button.textContent;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    button.textContent = "正在导出...";
    hideTooltip();

    try {
      if (typeof html2canvas !== "function") {
        throw new Error("截图组件未加载");
      }

      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      const root = document.documentElement;
      const width = Math.max(root.scrollWidth, document.body.scrollWidth);
      const height = Math.max(root.scrollHeight, document.body.scrollHeight);
      const scale = Math.min(2, window.devicePixelRatio || 1, 16384 / Math.max(width, height));
      const canvas = await html2canvas(document.body, {
        backgroundColor: getComputedStyle(document.body).backgroundColor,
        height,
        scale,
        scrollX: 0,
        scrollY: 0,
        useCORS: true,
        width,
        windowHeight: height,
        windowWidth: width,
      });
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) {
        throw new Error("无法生成图片文件");
      }

      const date = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `职数镜像-全景图-${date}.png`;
      link.href = url;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      button.textContent = "导出完成";
    } catch (error) {
      console.error("导出全景图失败：", error);
      button.textContent = "导出失败";
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
      window.setTimeout(() => {
        button.textContent = originalLabel;
      }, 1800);
    }
  });

  window.addEventListener(
    "resize",
    debounce(() => {
      renderRankChart();
      renderSalaryHistogram();
      renderFactorChart();
      renderLandscape();
      renderClusterChart();
      renderProfile();
    }, 180),
  );
}

function debounce(callback, delay) {
  let timer;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => callback(...args), delay);
  };
}

async function init() {
  try {
    const response = await fetch("/api/dashboard");
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.hint || error.error || "数据加载失败");
    }
    state.data = await response.json();
    renderMetrics();
    renderRankChart();
    renderSalaryHistogram();
    renderFactorChart();
    renderSalaryHeatmap();
    renderDimensionViews();
    renderFindings();
    renderMethodNotes();
    bindControls();
  } catch (error) {
    d3.select("main").html(
      `<div class="section-shell error-state"><div><h2>数据加载失败</h2><p>${error.message}</p></div></div>`,
    );
  }
}

init();
