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
      note: "The public game checks cover the shared Oracle proxy path. Paper and queue listeners are loopback-only, so GitHub-hosted runners cannot check them separately."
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
    return "Not configured";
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

  function quickCard(title, address, copyValue, slug, portText) {
    var row = findRow(slug) || {};
    var card = node("article", "fiesta-connect-card");
    var heading = node("div", "fiesta-connect-heading");
    heading.appendChild(node("h3", "", title));
    setBadge(heading, row.status || "unknown");
    card.appendChild(heading);
    card.appendChild(node("code", "fiesta-endpoint", address));
    var actions = node("div", "fiesta-connect-actions");
    var button = node("button", "fiesta-copy", "Copy IP");
    button.type = "button";
    button.setAttribute("aria-label", "Copy " + title + " address");
    button.addEventListener("click", function () {
      copyText(copyValue, button);
    });
    actions.appendChild(button);
    actions.appendChild(node("span", "fiesta-connect-meta", portText));
    card.appendChild(actions);
    if (row.playersOnline !== null && row.playersOnline !== undefined) {
      card.appendChild(
        node(
          "p",
          "fiesta-connect-meta",
          "Players online: " + row.playersOnline + (row.playersMax !== null ? " / " + row.playersMax : "")
        )
      );
    }
    return card;
  }

  function renderQuickConnect(main) {
    var old = main.querySelector(".fiesta-connect");
    if (old) old.remove();
    var section = node("section", "fiesta-connect");
    section.appendChild(node("h2", "", "Quick connect"));
    var grid = node("div", "fiesta-connect-grid");
    grid.appendChild(
      quickCard(
        "Java Edition",
        "fiesta.debarkak.xyz:25565",
        "fiesta.debarkak.xyz:25565",
        "java-edition",
        "TCP · Port 25565"
      )
    );
    grid.appendChild(
      quickCard(
        "Bedrock Edition",
        "fiesta.debarkak.xyz · Port 19132",
        "fiesta.debarkak.xyz",
        "bedrock-edition",
        "UDP · Port 19132"
      )
    );
    section.appendChild(grid);
    var header = main.querySelector(":scope > header");
    if (header) header.after(section);
    else main.prepend(section);
  }

  function makeMonitorCard(row) {
    var card = node("article", "fiesta-monitor-card " + statusClass(row.status));
    var heading = node("div", "fiesta-monitor-heading");
    heading.appendChild(node("h3", "", row.name));
    setBadge(heading, row.status);
    card.appendChild(heading);
    var stats = node("div", "fiesta-monitor-meta");
    stats.appendChild(node("span", "", "Uptime: " + (row.uptimeWeek || "—")));
    stats.appendChild(node("span", "", "Latency: " + (row.responseTime || row.time || 0) + " ms"));
    card.appendChild(stats);
    if (row.playersOnline !== null && row.playersOnline !== undefined) {
      card.appendChild(
        node(
          "p",
          "fiesta-check-detail",
          "Players: " + row.playersOnline + (row.playersMax !== null ? " / " + row.playersMax : "")
        )
      );
    }
    if (row.motd) card.appendChild(node("p", "fiesta-check-detail", row.motd));
    if (row.checkDetail && row.status !== "up") {
      card.appendChild(node("p", "fiesta-check-detail", row.checkDetail));
    }
    var link = node("a", "", "History and response-time graph");
    link.href = basePath + "/history/" + encodeURIComponent(row.slug);
    card.appendChild(link);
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
    var old = main.querySelector(".fiesta-service-groups");
    if (old) old.remove();
    var container = node("section", "fiesta-service-groups");
    groups.forEach(function (group) {
      var section = node("section", "fiesta-group");
      section.appendChild(node("h2", "", group.title));
      if (group.note) {
        section.appendChild(node("p", "fiesta-core-note", group.note));
      }
      var grid = node("div", "fiesta-monitor-grid");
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

  function renderAll() {
    var main = document.querySelector("#sapper main");
    if (!main) return false;
    renderQuickConnect(main);
    return renderGroups(main);
  }

  function renderIssues(issues) {
    var root = document.getElementById("fiesta-status-banner");
    if (!root) return;
    root.replaceChildren();
    (issues || []).forEach(function (issue) {
      var labels = (issue.labels || []).map(function (label) {
        return label.name;
      });
      var maintenance = labels.indexOf("maintenance") >= 0;
      var banner = node("article", "fiesta-alert" + (maintenance ? "" : " is-incident"));
      banner.appendChild(node("span", "fiesta-alert-mark", maintenance ? "🛠️" : "⚠️"));
      var copy = node("div", "fiesta-alert-copy");
      copy.appendChild(node("h2", "", (maintenance ? "Maintenance: " : "Incident: ") + issue.title));
      var body = String(issue.body || "").replace(/<!--[\s\S]*?-->/g, "").trim();
      if (body) copy.appendChild(node("p", "", body.slice(0, 600)));
      var link = node("a", "", "Issue details");
      link.href = issue.html_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      copy.appendChild(link);
      banner.appendChild(copy);
      root.appendChild(banner);
    });
  }

  function refreshIssues() {
    Promise.all(
      issueUrls.map(function (url) {
        return fetch(url, {
          headers: { Accept: "application/vnd.github+json" },
          cache: "no-store"
        }).then(function (response) {
          if (!response.ok) throw new Error("Issue request failed");
          return response.json();
        });
      })
    )
      .then(function (pages) {
        var byNumber = new Map();
        pages.forEach(function (issues) {
          issues.forEach(function (issue) {
            byNumber.set(issue.number, issue);
          });
        });
        renderIssues(Array.from(byNumber.values()));
      })
      .catch(function () {
        // Upptime's built-in incident section remains available if this request fails.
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
