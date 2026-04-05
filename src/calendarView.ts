import * as vscode from 'vscode';
import { getAccessToken } from './googleAuth';
import { fetchTodayEvents } from './googleCalendar';

export class CalendarViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'todayCalendar.calendarView';
  private _view?: vscode.WebviewView;

  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this._view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.getHtml();

    webviewView.webview.onDidReceiveMessage(msg => {
      if (msg.type === 'refresh') {
        this.refresh();
      }
    });

    this.refresh();
  }

  async refresh(): Promise<void> {
    if (!this._view) { return; }
    try {
      const token = await getAccessToken(this.context);
      const events = await fetchTodayEvents(token);
      this._view.webview.postMessage({
        type: 'update',
        events,
        lastUpdated: new Date().toISOString(),
        error: null,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this._view.webview.postMessage({
        type: 'update',
        events: [],
        lastUpdated: new Date().toISOString(),
        error: message,
      });
    }
  }

  private getHtml(): string {
    return /* html */`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --bg:        var(--vscode-sideBar-background, #252526);
    --fg:        var(--vscode-foreground, #cccccc);
    --fg-muted:  var(--vscode-descriptionForeground, #8a8a8a);
    --border:    var(--vscode-sideBarSectionHeader-border, #3c3c3c);
    --hover:     var(--vscode-list-hoverBackground, #2a2d2e);
    --font:      var(--vscode-font-family, 'Segoe UI', system-ui, sans-serif);
    --font-mono: var(--vscode-editor-font-family, 'SF Mono', 'Consolas', monospace);
    --font-size: var(--vscode-font-size, 13px);
    --accent:    var(--vscode-focusBorder, #007acc);
    --red:       var(--vscode-editorError-foreground, #f48771);
    --link:      var(--vscode-textLink-foreground, #3794ff);
  }

  html, body {
    background: var(--bg);
    color: var(--fg);
    font-family: var(--font);
    font-size: var(--font-size);
    height: 100%;
    overflow-x: hidden;
  }

  /* ── Header ── */
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px 6px;
    border-bottom: 1px solid var(--border);
    position: sticky;
    top: 0;
    background: var(--bg);
    z-index: 10;
  }

  .header-left { display: flex; flex-direction: column; gap: 1px; }

  .header-title {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--fg-muted);
  }

  .header-date {
    font-size: 11px;
    color: var(--fg);
    font-weight: 500;
  }

  .refresh-btn {
    background: none;
    border: 1px solid var(--border);
    color: var(--fg-muted);
    width: 20px;
    height: 20px;
    border-radius: 50%;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    line-height: 1;
    transition: color 0.1s, border-color 0.1s, background 0.1s;
    flex-shrink: 0;
    user-select: none;
  }

  .refresh-btn:hover {
    color: var(--fg);
    border-color: var(--fg-muted);
    background: var(--hover);
  }

  .refresh-btn.spinning { animation: spin 0.7s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .last-updated {
    font-size: 10px;
    color: var(--fg-muted);
    opacity: 0.55;
    padding: 3px 10px 2px;
    text-align: right;
  }

  /* ── All-day chips ── */
  .allday-section {
    padding: 6px 8px 2px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .allday-chip {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 2px;
    font-size: 10px;
    font-weight: 600;
    color: #fff;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    letter-spacing: 0.01em;
  }

  /* ── Events list ── */
  .events-list { padding: 2px 0 32px; }

  /* ── Now indicator ── */
  .now-line {
    display: flex;
    align-items: center;
    padding: 5px 8px;
    gap: 6px;
    pointer-events: none;
  }

  .now-label {
    font-size: 10px;
    font-family: var(--font-mono);
    color: var(--red);
    white-space: nowrap;
    flex-shrink: 0;
    font-weight: 600;
  }

  .now-rule {
    flex: 1;
    height: 1px;
    background: var(--red);
    opacity: 0.4;
  }

  /* ── Event card ── */
  .event-card {
    padding: 5px 10px 5px 8px;
    border-left: 2px solid transparent;
    margin: 1px 6px 1px 0;
    border-radius: 0 2px 2px 0;
    transition: background 0.1s;
    cursor: default;
  }

  .event-card:hover { background: var(--hover); }

  .event-card.past { opacity: 0.38; }

  .event-time {
    font-size: 10px;
    font-family: var(--font-mono);
    color: var(--fg-muted);
    margin-bottom: 2px;
    letter-spacing: 0.02em;
  }

  .event-title {
    font-size: 12px;
    font-weight: 600;
    color: var(--fg);
    line-height: 1.35;
    word-break: break-word;
  }

  /* ── Empty state ── */
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 36px 16px;
    color: var(--fg-muted);
    text-align: center;
    gap: 6px;
  }
  .empty-dot { font-size: 22px; opacity: 0.25; }
  .empty-text { font-size: 11px; opacity: 0.55; }

  /* ── Error state ── */
  .error-state {
    padding: 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .error-text {
    font-size: 11px;
    color: var(--red);
    line-height: 1.4;
    word-break: break-word;
  }
  .retry-link {
    font-size: 11px;
    color: var(--link);
    cursor: pointer;
    text-decoration: underline;
    background: none;
    border: none;
    padding: 0;
    font-family: var(--font);
    text-align: left;
  }

  /* ── Skeleton loading ── */
  .skeleton-list { padding: 6px 0; }
  .skeleton-card {
    padding: 6px 10px 6px 8px;
    margin: 3px 6px 3px 0;
    border-left: 2px solid var(--border);
    border-radius: 0 2px 2px 0;
  }
  .skeleton-line {
    height: 8px;
    border-radius: 2px;
    margin-bottom: 5px;
    background: linear-gradient(
      90deg,
      var(--border) 25%,
      var(--hover) 50%,
      var(--border) 75%
    );
    background-size: 200% 100%;
    animation: shimmer 1.6s ease-in-out infinite;
  }
  .skeleton-line.short { width: 45%; }
  .skeleton-line.long  { width: 78%; margin-bottom: 0; }
  @keyframes shimmer {
    0%   { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }
</style>
</head>
<body>

<div class="header">
  <div class="header-left">
    <span class="header-title">Today</span>
    <span class="header-date" id="header-date"></span>
  </div>
  <button class="refresh-btn" id="refresh-btn" title="Refresh events">↻</button>
</div>
<div class="last-updated" id="last-updated"></div>

<div id="root">
  <div class="skeleton-list">
    <div class="skeleton-card">
      <div class="skeleton-line short"></div>
      <div class="skeleton-line long"></div>
    </div>
    <div class="skeleton-card">
      <div class="skeleton-line short"></div>
      <div class="skeleton-line long"></div>
    </div>
    <div class="skeleton-card">
      <div class="skeleton-line short"></div>
      <div class="skeleton-line long"></div>
    </div>
  </div>
</div>

<script>
(function () {
  const vscode = acquireVsCodeApi();
  const root = document.getElementById('root');
  const lastUpdatedEl = document.getElementById('last-updated');
  const refreshBtn = document.getElementById('refresh-btn');
  const headerDate = document.getElementById('header-date');

  // Set header date
  const today = new Date();
  headerDate.textContent = today.toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric'
  });

  refreshBtn.addEventListener('click', () => {
    refreshBtn.classList.add('spinning');
    vscode.postMessage({ type: 'refresh' });
  });

  document.addEventListener('click', e => {
    if (e.target && e.target.classList.contains('retry-link')) {
      refreshBtn.classList.add('spinning');
      vscode.postMessage({ type: 'refresh' });
    }
  });

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtTime(iso) {
    if (!iso) { return ''; }
    return new Date(iso).toLocaleTimeString('en-US', {
      hour: 'numeric', minute: '2-digit', hour12: true
    });
  }

  function nowLabel() {
    return new Date().toLocaleTimeString('en-US', {
      hour: 'numeric', minute: '2-digit', hour12: true
    });
  }

  function render({ events, lastUpdated, error }) {
    refreshBtn.classList.remove('spinning');

    if (lastUpdated) {
      const d = new Date(lastUpdated);
      lastUpdatedEl.textContent = 'Updated ' + d.toLocaleTimeString('en-US', {
        hour: 'numeric', minute: '2-digit'
      });
    }

    if (error) {
      root.innerHTML =
        '<div class="error-state">' +
          '<div class="error-text">⚠ ' + esc(error) + '</div>' +
          '<button class="retry-link">Retry</button>' +
        '</div>';
      return;
    }

    if (!events || events.length === 0) {
      root.innerHTML =
        '<div class="empty-state">' +
          '<div class="empty-dot">◦</div>' +
          '<div class="empty-text">No events today</div>' +
        '</div>';
      return;
    }

    const now = new Date();
    const allDay = events.filter(e => e.allDay);
    const timed  = events.filter(e => !e.allDay);
    let html = '';

    // All-day chips
    if (allDay.length > 0) {
      html += '<div class="allday-section">';
      allDay.forEach(e => {
        html +=
          '<span class="allday-chip" style="background:' + esc(e.color) + 'cc" title="' + esc(e.calendarName) + '">' +
            esc(e.title) +
          '</span>';
      });
      html += '</div>';
    }

    // Timed events
    if (timed.length > 0) {
      html += '<div class="events-list">';
      let nowInjected = false;

      timed.forEach(e => {
        const start   = new Date(e.start);
        const end     = new Date(e.end);
        const past    = end < now;
        const ongoing = start <= now && now <= end;

        // Insert "now" line before the first future event
        if (!nowInjected && start > now) {
          nowInjected = true;
          html +=
            '<div class="now-line">' +
              '<span class="now-label">' + nowLabel() + '</span>' +
              '<div class="now-rule"></div>' +
            '</div>';
        }

        const timeStr = fmtTime(e.start) + ' – ' + fmtTime(e.end);
        const pastClass = (past && !ongoing) ? ' past' : '';
        html +=
          '<div class="event-card' + pastClass + '" style="border-left-color:' + esc(e.color) + '">' +
            '<div class="event-time">' + esc(timeStr) + '</div>' +
            '<div class="event-title">' + esc(e.title) + '</div>' +
          '</div>';
      });

      // All events are past — now line goes at the end
      if (!nowInjected) {
        html +=
          '<div class="now-line">' +
            '<span class="now-label">' + nowLabel() + '</span>' +
            '<div class="now-rule"></div>' +
          '</div>';
      }

      html += '</div>';
    }

    root.innerHTML = html;
  }

  window.addEventListener('message', event => {
    if (event.data && event.data.type === 'update') {
      render(event.data);
    }
  });
}());
</script>
</body>
</html>`;
  }
}
