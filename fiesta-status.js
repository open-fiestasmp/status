(function () {
  "use strict";

  var summaryUrl = "https://raw.githubusercontent.com/open-fiestasmp/status/master/history/summary.json";
  var issueUrls = [
    "https://api.github.com/repos/open-fiestasmp/status/issues?state=open&labels=status&per_page=50",
    "https://api.github.com/repos/open-fiestasmp/status/issues?state=open&labels=maintenance&per_page=50"
  ];
  var basePath = "/status";
  var latestRows = [];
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
      name.appendChild(node("span", "ms-brand-version", "Open-FiestaSMP • live checks every 5 minutes"));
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
    copy.appendChild(node("p", "fiesta-overview-copy", "Game checks verify the Java or Bedrock status response. Website checks verify an HTTP response."));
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
    addMonitorRow(body, "Uptime", row.uptime || "—");
    var response = row.responseTime !== undefined && row.responseTime !== null ? row.responseTime + " ms" : "—";
    addMonitorRow(body, "Response", response);
    addMonitorRow(body, "Last checked", checkedAt(row.lastUpdated));
    var players = playerText(row);
    if (players) addMonitorRow(body, "Players", players);
    var detail = readableDetail(row);
    if (detail) body.appendChild(node("p", "fiesta-monitor-detail is-down", detail));

    var link = node("a", "", "View check history");
    link.href = basePath + "/history/" + encodeURIComponent(row.slug);
    body.appendChild(link);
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
    if (old) old.remove();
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
        latestRows = Array.isArray(rows) ? rows : [];
        renderAll();
      })
      .catch(function () {
        latestRows = [];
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
    window.setInterval(refreshSummary, 60000);
    window.setInterval(refreshIssues, 300000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
