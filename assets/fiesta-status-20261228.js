(function () {
  "use strict";

  var summaryUrl = "https://raw.githubusercontent.com/open-fiestasmp/status/master/history/summary.json";
  var historyUrl = "https://raw.githubusercontent.com/open-fiestasmp/status/master/history/minute-uptime/";
  var issueUrls = [
    "https://api.github.com/repos/open-fiestasmp/status/issues?state=open&labels=status&per_page=50",
    "https://api.github.com/repos/open-fiestasmp/status/issues?state=open&labels=maintenance&per_page=50"
  ];
  var latestRows = [];
  var lastSummarySignature = "";
  var openHistory = new Set();
  var historyStates = new Map();
  var historyRanges = [
    { key: "hour", short: "1h", label: "Last hour", span: 3600, buckets: 60 },
    { key: "day", short: "24h", label: "24 hours", span: 86400, buckets: 24 },
    { key: "week", short: "7d", label: "7 days", span: 604800, buckets: 7 },
    { key: "month", short: "30d", label: "30 days", span: 2592000, buckets: 30 },
    { key: "all", short: "All", label: "Lifetime", span: 0, buckets: 60 }
  ];
  var groups = [
    {
      title: "Public Endpoints",
      slugs: ["java-edition", "bedrock-edition", "luna-java-endpoint", "luna-bedrock-endpoint"]
    },
    {
      title: "Core Infrastructure",
      slugs: [],
      note: "Java and Bedrock checks reach the shared Oracle proxy. The main Paper and queue backends are loopback-only, so these public checks cannot show their individual health."
    },
    {
      title: "Web & Community",
      slugs: ["website", "news", "updates", "connection-test", "fiesta-login", "bluemap"]
    }
  ];

  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function statusText(status) {
    if (status === "up") return "Operational";
    if (status === "down") return "Down";
    if (status === "degraded") return "Degraded";
    return "Waiting for check";
  }

  function statusClass(status) {
    if (status === "up") return "is-up";
    if (status === "down") return "is-down";
    if (status === "degraded") return "is-degraded";
    return "is-unknown";
  }

  function setBadge(parent, status) {
    parent.appendChild(node("span", "fiesta-status-pill " + statusClass(status), statusText(status)));
  }

  function findRow(slug) {
    return latestRows.find(function (row) {
      return row.slug === slug;
    });
  }

  function addFooterLink(parent, label, href, external) {
    parent.appendChild(node("span", "ms-footer-sep", "•"));
    var link = node("a", "", label);
    link.href = href;
    if (external) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    parent.appendChild(link);
  }

  function buildFooter(footer) {
    var bottom = node("div", "ms-footer-bottom");
    var brand = node("div", "ms-footer-brand");
    var icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("class", "ms-footer-icon");
    icon.setAttribute("aria-hidden", "true");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2h1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z");
    icon.appendChild(path);
    brand.appendChild(icon);
    brand.appendChild(node("span", "", "FiestaSMP • Player-Run Minecraft Survival"));

    var copy = node("div", "ms-footer-copy");
    copy.appendChild(node("span", "", "© 2019 - 2026 debarkak • 2026 - 2027 FiestaSMP Team"));
    addFooterLink(copy, "Home", "https://open-fiestasmp.github.io/");
    addFooterLink(copy, "Rules", "https://open-fiestasmp.github.io/terms.html");
    addFooterLink(copy, "Gallery", "https://open-fiestasmp.github.io/gallery.html");
    addFooterLink(copy, "News", "https://open-fiestasmp.github.io/news/");
    addFooterLink(copy, "Support", "https://open-fiestasmp.github.io/contactsupport.html");
    addFooterLink(copy, "Live Map", "https://fiesta.debarkak.xyz/map/", true);

    bottom.appendChild(brand);
    bottom.appendChild(copy);
    footer.replaceChildren(bottom);
  }

  function decorateShell(main) {
    var app = document.getElementById("sapper");
    var nav = app && app.querySelector(":scope > nav");
    if (!app || !nav || !main) return false;

    app.classList.add("ms-page-container", "fiesta-status-page");
    if (!app.querySelector(":scope > header.ms-header-brand")) {
      var header = node("header", "ms-header-brand");
      var brandLink = node("a", "ms-brand-link");
      brandLink.href = "https://open-fiestasmp.github.io/";
      var logo = node("img", "ms-logo-img");
      logo.src = "https://open-fiestasmp.github.io/server-icon.webp";
      logo.alt = "FiestaSMP Logo";
      logo.width = 40;
      logo.height = 40;
      logo.decoding = "async";
      brandLink.appendChild(logo);

      var name = node("div", "");
      var title = node("span", "ms-brand-title", "Fiesta");
      title.appendChild(node("em", "", "SMP"));
      name.appendChild(title);
      name.appendChild(node("span", "ms-brand-subtitle", "Server Status & Uptime"));
      name.appendChild(node("span", "ms-brand-version", "Page refreshes every 10 sec • probes every 5 min"));
      brandLink.appendChild(name);
      header.appendChild(brandLink);

      var badges = node("div", "ms-header-badges");
      badges.appendChild(node("span", "ms-pill-badge", "Season 2"));
      var toggle = node("button", "ms-mobile-toggle");
      toggle.type = "button";
      toggle.setAttribute("aria-label", "Toggle navigation");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-controls", "fiesta-status-navigation");
      var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      var iconPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      iconPath.setAttribute("d", "M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z");
      svg.appendChild(iconPath);
      toggle.appendChild(svg);
      toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
      badges.appendChild(toggle);
      header.appendChild(badges);
      app.insertBefore(header, nav);
    }

    nav.classList.add("ms-navbar");
    nav.id = "fiesta-status-navigation";
    var navWrap = nav.querySelector(":scope > .container");
    if (navWrap) {
      navWrap.classList.remove("container");
      navWrap.classList.add("ms-navbar-inner");
      var oldBrand = navWrap.querySelector(":scope > div");
      if (oldBrand) oldBrand.remove();
      var list = navWrap.querySelector(":scope > ul");
      if (list) {
        list.className = "ms-nav-list";
        Array.prototype.forEach.call(list.querySelectorAll(":scope > li"), function (item) {
          item.className = "ms-nav-item";
          var link = item.querySelector("a");
          if (!link) return;
          link.className = "ms-nav-link";
          if (link.textContent.trim().toLowerCase() === "status") {
            item.classList.add("active");
            link.classList.add("active");
            link.setAttribute("aria-current", "page");
          } else {
            link.removeAttribute("aria-current");
          }
        });
      }
    }

    main.classList.remove("container");
    main.classList.add("ms-page-body");
    var pageHeader = main.querySelector(":scope > header");
    if (pageHeader) pageHeader.classList.add("ms-page-header");
    var banner = document.getElementById("fiesta-status-banner");
    if (banner && !main.contains(banner)) {
      main.insertBefore(banner, pageHeader || main.firstElementChild);
    }

    var footer = app.querySelector(":scope > footer");
    if (footer) {
      footer.className = "ms-footer";
      if (!footer.querySelector(".ms-footer-bottom")) buildFooter(footer);
    }
    return true;
  }

  function copyText(value, button) {
    function success() {
      var original = button.textContent;
      button.textContent = "Copied";
      window.setTimeout(function () {
        button.textContent = original;
      }, 1400);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(success).catch(function () {
        fallbackCopy(value, success);
      });
    } else {
      fallbackCopy(value, success);
    }
  }

  function fallbackCopy(value, done) {
    var input = document.createElement("textarea");
    input.value = value;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.left = "-9999px";
    document.body.appendChild(input);
    input.select();
    try {
      document.execCommand("copy");
      done();
    } finally {
      document.body.removeChild(input);
    }
  }

  function playerText(row) {
    if (row.playersOnline === null || row.playersOnline === undefined) return "";
    var text = row.playersOnline + " online";
    if (row.playersMax !== null && row.playersMax !== undefined && row.playersMax > 0) {
      text = row.playersOnline + " / " + row.playersMax + " online";
    }
    return text;
  }

  function quickCard(title, address, hint, copyValue, slug, portText, editionClass) {
    var row = findRow(slug) || {};
    var card = node("article", "connection-card fiesta-connect-card " + editionClass);
    var heading = node("div", "conn-header fiesta-connect-heading");
    heading.appendChild(node("span", "conn-title", title));
    heading.appendChild(node("span", "conn-port-pill", portText));
    card.appendChild(heading);

    var status = node("div", "fiesta-connect-status");
    setBadge(status, row.status || "unknown");
    card.appendChild(status);

    var addressRow = node("div", "conn-address-row");
    addressRow.appendChild(node("span", "conn-address fiesta-connect-address", address));
    addressRow.appendChild(node("span", "conn-hint fiesta-connect-hint", hint));
    card.appendChild(addressRow);

    var actions = node("div", "fiesta-connect-actions");
    var button = node("button", "ms-btn-aero-primary ms-btn-aero-copy fiesta-copy", title === "Java Edition" ? "Copy Java address" : "Copy Bedrock host");
    button.type = "button";
    button.setAttribute("aria-label", "Copy " + title + " address");
    button.addEventListener("click", function () {
      copyText(copyValue, button);
    });
    actions.appendChild(button);
    var players = playerText(row);
    if (players) actions.appendChild(node("span", "fiesta-connect-meta", players));
    card.appendChild(actions);
    return card;
  }

  function renderOverview(main) {
    var old = main.querySelector(":scope > .fiesta-overview");
    if (old) old.remove();
    var up = latestRows.filter(function (row) { return row.status === "up"; }).length;
    var down = latestRows.filter(function (row) { return row.status === "down"; }).length;
    var degraded = latestRows.filter(function (row) { return row.status === "degraded"; }).length;
    var unknown = latestRows.filter(function (row) { return row.status !== "up" && row.status !== "down" && row.status !== "degraded"; }).length;
    var className = "fiesta-overview";
    if (down) className += " is-down";
    else if (degraded) className += " is-degraded";
    else if (unknown || !latestRows.length) className += " is-unknown";

    var overview = node("section", className);
    overview.setAttribute("aria-live", "polite");
    var copy = node("div", "");
    var title = "All services operational";
    if (down) title = down + (down === 1 ? " service needs attention" : " services need attention");
    else if (degraded) title = degraded + (degraded === 1 ? " service is degraded" : " services are degraded");
    else if (unknown || !latestRows.length) title = "Waiting for the first status check";
    copy.appendChild(node("h2", "fiesta-overview-title", title));
    copy.appendChild(node("p", "fiesta-overview-copy", "Status data refreshes every 10 seconds. Endpoint probes run about every five minutes; the one-minute timeline carries each result forward between checks."));
    var count = latestRows.length ? up + " of " + latestRows.length + " checks operational" : "No check results yet";
    if (down) count += " • " + down + (down === 1 ? " down" : " down");
    if (degraded) count += " • " + degraded + " degraded";
    if (unknown) count += " • " + unknown + " waiting";
    overview.appendChild(copy);
    overview.appendChild(node("p", "fiesta-overview-count", count));

    var header = main.querySelector(":scope > header");
    if (header) header.after(overview);
    else main.prepend(overview);
  }

  function renderQuickConnect(main) {
    var old = main.querySelector(":scope > .fiesta-connect");
    if (old) old.remove();
    var section = node("section", "fiesta-connect");
    var heading = node("div", "fiesta-section-heading");
    heading.appendChild(node("h2", "", "Join FiestaSMP"));
    heading.appendChild(node("p", "", "Choose Java or Bedrock"));
    section.appendChild(heading);

    var grid = node("div", "connection-panel fiesta-connect-grid");
    grid.appendChild(quickCard(
      "Java Edition",
      "fiesta.debarkak.xyz:25565",
      "Java • TCP port 25565",
      "fiesta.debarkak.xyz:25565",
      "java-edition",
      "Port 25565",
      "java-card"
    ));
    grid.appendChild(quickCard(
      "Bedrock Edition",
      "fiesta.debarkak.xyz",
      "Bedrock • enter port 19132",
      "fiesta.debarkak.xyz",
      "bedrock-edition",
      "Port 19132",
      "bedrock-card"
    ));
    section.appendChild(grid);

    var overview = main.querySelector(":scope > .fiesta-overview");
    var header = main.querySelector(":scope > header");
    if (overview) overview.after(section);
    else if (header) header.after(section);
    else main.prepend(section);
  }

  function checkedAt(value) {
    var date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return "Waiting for check";
    return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
  }

  function historyState(slug) {
    if (!historyStates.has(slug)) {
      historyStates.set(slug, { range: "hour", data: null, loading: false, error: false });
    }
    return historyStates.get(slug);
  }

  function timelineBuckets(data, rangeKey) {
    var range = historyRanges.find(function (item) { return item.key === rangeKey; }) || historyRanges[0];
    var samples = (data.samples || []).map(function (sample) {
      return { at: Array.isArray(sample) ? Number(sample[0]) : Date.parse(sample.at) / 1000, status: Array.isArray(sample) ? sample[1] : sample.status };
    }).filter(function (sample) { return Number.isFinite(sample.at); }).sort(function (a, b) { return a.at - b.at; });
    if (!samples.length) return [];

    var now = Date.now() / 1000;
    var start = range.key === "all" ? samples[0].at : now - range.span;
    var end = now;
    var count = range.key === "all"
      ? (end - start <= 3600 ? 60 : Math.min(60, Math.max(1, Math.ceil((end - start) / 3600))))
      : range.buckets;
    var width = (end - start) / count;
    var output = [];
    for (var index = 0; index < count; index += 1) {
      var left = start + index * width;
      var right = index === count - 1 ? end : start + (index + 1) * width;
      if (range.key === "hour") {
        var target = Math.min(right, now);
        var latest = null;
        for (var sampleIndex = 0; sampleIndex < samples.length; sampleIndex += 1) {
          if (samples[sampleIndex].at > target) break;
          latest = samples[sampleIndex];
        }
        var minuteStatus = latest && target - latest.at <= 600 ? latest.status : "unknown";
        if (minuteStatus === "degraded") minuteStatus = "mixed";
        output.push({ start: left, end: right, status: minuteStatus, up: minuteStatus === "up" ? 60 : 0, down: minuteStatus === "down" ? 60 : 0, degraded: minuteStatus === "mixed" ? 60 : 0, covered: minuteStatus === "unknown" ? 0 : 60 });
        continue;
      }
      var up = 0;
      var down = 0;
      var degraded = 0;
      samples.forEach(function (sample, sampleIndex) {
        var nextAt = sampleIndex + 1 < samples.length ? samples[sampleIndex + 1].at : Infinity;
        var segmentStart = Math.max(left, sample.at);
        var segmentEnd = Math.min(right, nextAt, sample.at + 600);
        var seconds = Math.max(0, segmentEnd - segmentStart);
        if (sample.status === "up") up += seconds;
        else if (sample.status === "down") down += seconds;
        else if (sample.status === "degraded") degraded += seconds;
      });
      var covered = up + down + degraded;
      var ratio = covered / Math.max(1, right - left);
      var status = "unknown";
      if (ratio >= 0.5) {
        if (degraded > 0 || (up > 0 && down > 0)) status = "mixed";
        else if (down > 0) status = "down";
        else status = "up";
      }
      output.push({ start: left, end: right, status: status, up: up, down: down, degraded: degraded, covered: covered });
    }
    return output;
  }

  function makeTimelineLabel(bucket, range) {
    var formatter = new Intl.DateTimeFormat(undefined, {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
    });
    var start = formatter.format(new Date(bucket.start * 1000));
    var end = formatter.format(new Date(bucket.end * 1000));
    if (range.key === "hour") {
      var minuteStatus = bucket.status === "unknown" ? "No recent probe data" : bucket.status === "mixed" ? "Mixed or degraded" : statusText(bucket.status);
      return start + " · " + minuteStatus;
    }
    var total = Math.max(1, bucket.end - bucket.start);
    var upPercent = Math.round((bucket.up / total) * 100);
    var coveragePercent = Math.round((bucket.covered / total) * 100);
    return start + " – " + end + " · " + upPercent + "% up · " + coveragePercent + "% with recent probe data";
  }

  function renderHistory(row, details) {
    var panel = details.querySelector(".fiesta-uptime-panel");
    if (!panel) return;
    var state = historyState(row.slug);
    panel.replaceChildren();
    if (state.loading) {
      panel.appendChild(node("p", "fiesta-uptime-message", "Loading uptime history…"));
      return;
    }
    if (state.error) {
      panel.appendChild(node("p", "fiesta-uptime-message", "Couldn’t load probe history."));
      var retry = node("button", "fiesta-timeline-button", "Try again");
      retry.type = "button";
      retry.addEventListener("click", function () { loadHistory(row, details, true); });
      panel.appendChild(retry);
      return;
    }
    if (!state.data || !state.data.samples || !state.data.samples.length) {
      panel.appendChild(node("p", "fiesta-uptime-message", "Probe history will appear after the next completed check."));
      return;
    }

    var controls = node("div", "fiesta-timeline-controls");
    historyRanges.forEach(function (range) {
      var button = node("button", "fiesta-timeline-button" + (state.range === range.key ? " is-selected" : ""), range.short);
      button.type = "button";
      button.setAttribute("aria-label", range.label);
      button.setAttribute("aria-pressed", state.range === range.key ? "true" : "false");
      button.addEventListener("click", function () {
        state.range = range.key;
        renderHistory(row, details);
      });
      controls.appendChild(button);
    });
    panel.appendChild(controls);

    var range = historyRanges.find(function (item) { return item.key === state.range; }) || historyRanges[0];
    var buckets = timelineBuckets(state.data, state.range);
    var bars = node("div", "fiesta-uptime-bars");
    bars.style.setProperty("--fiesta-bar-count", String(buckets.length));
    bars.setAttribute("role", "img");
    bars.setAttribute("aria-label", range.label + " uptime timeline, " + buckets.length + " time periods");
    buckets.forEach(function (bucket) {
      var bar = node("span", "fiesta-uptime-bar is-" + bucket.status);
      var title = makeTimelineLabel(bucket, range);
      bar.title = title;
      bar.setAttribute("aria-label", title);
      bars.appendChild(bar);
    });
    panel.appendChild(bars);
    var labels = node("div", "fiesta-timeline-axis");
    labels.appendChild(node("span", "", range.key === "hour" ? "60 minutes ago" : "Start"));
    labels.appendChild(node("span", "", "Now"));
    panel.appendChild(labels);

    var legend = node("div", "fiesta-timeline-legend");
    [["is-up", "Up"], ["is-down", "Down"], ["is-mixed", "Mixed"], ["is-unknown", "No recent data"]].forEach(function (item) {
      var entry = node("span", "fiesta-timeline-key");
      entry.appendChild(node("i", item[0]));
      entry.appendChild(node("span", "", item[1]));
      legend.appendChild(entry);
    });
    panel.appendChild(legend);
    panel.appendChild(node("p", "fiesta-uptime-message", "The 1h view has one bar per minute. Wider ranges group the timeline into larger periods. Probes run about every five minutes; a result is carried forward for up to 10 minutes, then shown as no recent data."));
    var firstRawSample = state.data.samples[0];
    var firstSampleAt = Array.isArray(firstRawSample) ? Number(firstRawSample[0]) * 1000 : Date.parse(firstRawSample.at);
    var firstSample = new Date(firstSampleAt);
    var coverage = "Probe history starts " + new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(firstSample) + ".";
    if (range.key === "all") panel.appendChild(node("p", "fiesta-uptime-message", coverage));
  }

  function loadHistory(row, details, force) {
    var state = historyState(row.slug);
    if (state.loading || (!force && state.data)) {
      renderHistory(row, details);
      return;
    }
    state.loading = true;
    state.error = false;
    renderHistory(row, details);
    fetch(historyUrl + encodeURIComponent(row.slug) + ".json?t=" + Date.now(), { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("History request failed");
        return response.json();
      })
      .then(function (data) {
        if (!Array.isArray(data.samples)) throw new Error("Invalid history data");
        state.data = data;
      })
      .catch(function () { state.error = true; })
      .then(function () {
        state.loading = false;
        renderHistory(row, details);
      });
  }

  function addMonitorRow(parent, label, value, valueClass) {
    var row = node("div", "fiesta-monitor-row");
    row.appendChild(node("span", "", label));
    row.appendChild(node("strong", valueClass || "", value));
    parent.appendChild(row);
  }

  function readableDetail(row) {
    if (row.status === "down" && row.checkDetail === "TimeoutError") {
      return "Timed out from a GitHub Actions runner. Checks from other locations can differ.";
    }
    if (row.status === "down" && row.checkDetail) return "Check failed: " + row.checkDetail;
    return "";
  }

  function makeMonitorCard(row) {
    var card = node("article", "ms-directory-card fiesta-monitor-card " + statusClass(row.status));
    var heading = node("div", "ms-dir-header fiesta-monitor-heading");
    heading.appendChild(node("h3", "", row.name));
    setBadge(heading, row.status);
    card.appendChild(heading);

    var body = node("div", "ms-dir-body fiesta-monitor-body");
    addMonitorRow(body, "Status", statusText(row.status), statusClass(row.status));
    addMonitorRow(body, "Lifetime uptime", row.uptime || "—");
    var response = row.responseTime !== undefined && row.responseTime !== null ? row.responseTime + " ms" : "—";
    addMonitorRow(body, "Response", response);
    addMonitorRow(body, "Last checked", checkedAt(row.lastUpdated));
    var players = playerText(row);
    if (players) addMonitorRow(body, "Players", players);
    var detail = readableDetail(row);
    if (detail) body.appendChild(node("p", "fiesta-monitor-detail is-down", detail));

    var details = node("details", "fiesta-uptime-details");
    details.dataset.historySlug = row.slug;
    details.open = openHistory.has(row.slug);
    var summary = node("summary", "fiesta-uptime-summary");
    summary.appendChild(node("span", "", "Uptime history"));
    summary.appendChild(node("span", "fiesta-uptime-summary-hint", "minute view"));
    details.appendChild(summary);
    details.appendChild(node("div", "fiesta-uptime-panel"));
    details.addEventListener("toggle", function () {
      if (details.open) {
        openHistory.add(row.slug);
        loadHistory(row, details, false);
      } else {
        openHistory.delete(row.slug);
      }
    });
    body.appendChild(details);
    if (details.open) loadHistory(row, details, true);
    card.appendChild(body);
    return card;
  }

  function renderGroups(main) {
    var live = main.querySelector("section.live-status");
    if (!live) return false;
    live.classList.add("fiesta-hidden-native-status");
    var filters = live.previousElementSibling;
    if (filters && filters.querySelector && filters.querySelector('input[name="d"]')) {
      filters.classList.add("fiesta-hidden-native-status");
    }
    var old = main.querySelector(":scope > .fiesta-service-groups");
    if (old) {
      Array.prototype.forEach.call(old.querySelectorAll("details[data-history-slug]"), function (details) {
        if (details.open) openHistory.add(details.dataset.historySlug);
      });
      old.remove();
    }
    var container = node("section", "fiesta-service-groups");
    groups.forEach(function (group) {
      var section = node("section", "fiesta-group");
      var heading = node("div", "section-header-row");
      heading.appendChild(node("h2", "section-header-title", group.title));
      if (group.slugs.length) {
        heading.appendChild(node("span", "section-header-subtitle", group.slugs.length + " checks"));
      }
      section.appendChild(heading);
      if (group.note) section.appendChild(node("p", "ms-callout-info fiesta-core-note", group.note));
      var grid = node("div", "ms-directory-grid fiesta-monitor-grid");
      group.slugs.forEach(function (slug) {
        var row = findRow(slug);
        if (row) grid.appendChild(makeMonitorCard(row));
      });
      if (grid.childElementCount) section.appendChild(grid);
      container.appendChild(section);
    });
    live.before(container);
    return true;
  }

  function showNativeIncidentSection(show) {
    var main = document.querySelector("#sapper main");
    if (!main) return;
    Array.prototype.forEach.call(main.querySelectorAll("section"), function (section) {
      var heading = section.querySelector(":scope > h2");
      if (heading && heading.textContent.trim().toLowerCase() === "active incidents") {
        section.classList.toggle("fiesta-hidden-native-status", !show);
      }
    });
  }

  function renderAll() {
    var main = document.querySelector("#sapper main");
    if (!main || !decorateShell(main)) return false;
    renderOverview(main);
    renderQuickConnect(main);
    return renderGroups(main);
  }

  function renderIssues(issues) {
    var root = document.getElementById("fiesta-status-banner");
    if (!root) return;
    showNativeIncidentSection(false);
    root.replaceChildren();
    (issues || []).forEach(function (issue) {
      var labels = (issue.labels || []).map(function (label) { return label.name; });
      var maintenance = labels.indexOf("maintenance") >= 0;
      var banner = node("article", "fiesta-alert ms-callout-info" + (maintenance ? "" : " is-incident"));
      banner.appendChild(node("span", "fiesta-alert-mark", maintenance ? "MAINTENANCE" : "INCIDENT"));
      var copy = node("div", "fiesta-alert-copy");
      var title = String(issue.title || "").replace(/^[^A-Za-z0-9]+/, "").trim();
      copy.appendChild(node("h2", "", title || "Status update"));
      var body = String(issue.body || "").replace(/<!--[\s\S]*?-->/g, "").trim();
      var summary = body.split(/\n\s*\n/).map(function (paragraph) { return paragraph.trim(); }).filter(Boolean)[0];
      if (summary) copy.appendChild(node("p", "", summary.slice(0, 240)));
      var link = node("a", "", "Open incident details");
      link.href = issue.html_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      copy.appendChild(link);
      banner.appendChild(copy);
      root.appendChild(banner);
    });
  }

  function refreshIssues() {
    Promise.all(issueUrls.map(function (url) {
      return fetch(url, {
        headers: { Accept: "application/vnd.github+json" },
        cache: "no-store"
      }).then(function (response) {
        if (!response.ok) throw new Error("Issue request failed");
        return response.json();
      });
    }))
      .then(function (pages) {
        var byNumber = new Map();
        pages.forEach(function (issues) {
          issues.forEach(function (issue) { byNumber.set(issue.number, issue); });
        });
        renderIssues(Array.from(byNumber.values()));
      })
      .catch(function () {
        showNativeIncidentSection(true);
      });
  }

  function refreshSummary() {
    fetch(summaryUrl + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("Summary request failed");
        return response.json();
      })
      .then(function (rows) {
        var incoming = Array.isArray(rows) ? rows : [];
        var signature = JSON.stringify(incoming.map(function (row) {
          return [row.slug, row.lastUpdated, row.status, row.uptime, row.responseTime, row.playersOnline];
        }));
        if (signature === lastSummarySignature) return;
        lastSummarySignature = signature;
        latestRows = incoming;
        renderAll();
      })
      .catch(function () {
        renderAll();
      });
  }

  function start() {
    refreshSummary();
    refreshIssues();
    var attempts = 0;
    var waitForApp = window.setInterval(function () {
      attempts += 1;
      if (renderAll() || attempts > 80) window.clearInterval(waitForApp);
    }, 250);
    window.setInterval(refreshSummary, 10000);
    window.setInterval(refreshIssues, 60000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
