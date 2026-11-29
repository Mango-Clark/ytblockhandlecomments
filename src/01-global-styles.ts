
	/* ----------------------------------------------------------
	 * 0. Global styles
	 * ---------------------------------------------------------- */
	export const style = document.createElement('style');
	style.id = 'yt-comment-blocker-styles';
	style.textContent = `
    :root{--tm-font-scale:1.08;--tm-ui-scale:1.08}
			:root{--tm-theme-background:#f8f9fa;--tm-theme-surface:#fff;--tm-theme-text:#202124;--tm-theme-muted:#5f6368;--tm-theme-border:#d0d7de;--tm-theme-primary:#065fd4;--tm-theme-danger:#b3261e}
    .tm-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#323232;color:#fff;padding:calc(8px * var(--tm-ui-scale)) calc(16px * var(--tm-ui-scale));border-radius:6px;opacity:0;transition:opacity .2s ease;z-index:10000;font-size:calc(15px * var(--tm-font-scale));pointer-events:none}
    .tm-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;z-index:10000}
    .tm-dialog{background:#fff;color:#000;padding:calc(24px * var(--tm-ui-scale)) calc(28px * var(--tm-ui-scale));border-radius:12px;width:min(calc(980px * var(--tm-ui-scale)),94vw);max-width:calc(980px * var(--tm-ui-scale));box-shadow:0 10px 30px rgba(0,0,0,.25);max-height:84vh;display:flex;flex-direction:column;font-size:calc(14px * var(--tm-font-scale))}
    .tm-dialog header{margin:0 0 14px 0;font-size:18px;font-weight:700}
    .tm-dialog .tm-content{flex:1 1 auto;overflow:auto;min-height:0}
    .tm-language-picker{display:flex;flex-direction:column;gap:8px;min-width:0}
    .tm-language-picker select{box-sizing:border-box;width:100%;min-width:0;max-width:100%;min-height:36px;padding:7px 10px;border:1px solid var(--tm-theme-border);border-radius:8px;background:var(--tm-theme-surface);color:var(--tm-theme-text);font:inherit}
    .tm-dialog footer{display:flex;justify-content:flex-end;gap:8px;margin-top:16px;flex-wrap:wrap}
    .tm-dialog button{padding:10px 16px;border:none;border-radius:8px;font-size:14px;cursor:pointer}
    .tm-dialog button.primary{background:#065fd4;color:#fff}
    .tm-dialog button.secondary{background:#eee;color:#000}
    .tm-dialog button.danger{background:#b3261e;color:#fff}
    .tm-dialog button[disabled]{opacity:.6;cursor:not-allowed}
    .tm-dialog button[disabled][aria-busy="true"]{cursor:wait}
    .tm-dialog textarea{width:100%;height:260px;resize:vertical;margin-top:8px;font-family:monospace;font-size:14px}
    .tm-block-list{list-style:none;padding:0;margin:0}
    .tm-block-list li{display:flex;justify-content:space-between;align-items:flex-start;padding:10px 0;gap:12px;word-break:break-word;border-bottom:1px solid #ececec}
    .tm-block-list li:last-child{border-bottom:none}
    .tm-block-list li button{padding:4px 12px;border:none;border-radius:8px;font-size:13px;cursor:pointer;background:#d32f2f;color:#fff;flex:0 0 auto}
    .tm-block-main{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1 1 auto}
    .tm-block-label{font-weight:600;word-break:break-all}
    .tm-block-badges{display:flex;gap:6px;flex-wrap:wrap}
    .tm-badge{display:inline-flex;align-items:center;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:600;background:#f1f3f4;color:#333}
    .tm-badge.handle-only{background:#fff4d6;color:#8a5b00}
    .tm-badge.paired{background:#e3f5ea;color:#1d6f42}
    .tm-badge.stale{background:#ffe5cc;color:#a45100}
    .tm-badge.mismatch{background:#fde2e1;color:#b42318}
    .tm-badge.unverified{background:#ecebff;color:#5243aa}
    .tm-badge.ucid{background:#e4f0ff;color:#0b57d0}
    .tm-badge.regex{background:#ececec;color:#444}
    .tm-block-meta{font-size:12px;line-height:1.5;color:#5f6368}
    .tm-pair-state-reason{font-weight:600;overflow-wrap:anywhere}
    .tm-section{border:1px solid #e5e5e5;border-radius:12px;padding:14px 16px;margin-bottom:14px}
    .tm-section h3{margin:0 0 10px 0;font-size:15px}
    .tm-settings-panel{padding:0;border:none;overflow:visible}
    .tm-settings-panel > h3{padding:0}
    .tm-settings-intro{padding:0;margin:0 0 14px}
    .tm-settings-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px}
    .tm-settings-layout{display:grid;grid-template-columns:170px minmax(0,1fr);gap:16px;align-items:start}
    .tm-settings-main{min-width:0}
    .tm-settings-nav{position:sticky;top:0;display:flex;flex-direction:column;gap:6px;padding:8px 0;background:var(--tm-theme-surface);z-index:2}
    .tm-settings-nav button{text-align:left;overflow-wrap:anywhere}
    .tm-settings-nav button[aria-current="location"]{outline:2px solid var(--tm-theme-primary);outline-offset:-2px}
    .tm-settings-list > li{scroll-margin-top:12px}
    .tm-settings-main [tabindex="-1"]:focus{outline:2px solid var(--tm-theme-primary);outline-offset:-2px}
    @media(max-width:700px){.tm-settings-layout{grid-template-columns:minmax(0,1fr)}.tm-settings-nav{flex-direction:row;flex-wrap:wrap;gap:4px}.tm-settings-nav button{padding:7px 9px;font-size:12px}.tm-settings-list > li{scroll-margin-top:120px}}
    .tm-settings-layout .tm-settings-list > .tm-setting-group{display:flex;flex-direction:column;gap:14px;border:1px solid var(--tm-theme-border);border-radius:12px;padding:14px 16px;margin:0;min-width:0;background:var(--tm-theme-surface)}
    .tm-settings-list > .tm-setting-group > h4{margin:0;font-size:15px;line-height:1.4;color:var(--tm-theme-text)}
    .tm-setting-controls{display:flex;flex-direction:column;gap:10px;min-width:0}
    .tm-settings-layout .tm-setting-controls{gap:14px}
    .tm-settings-layout .tm-setting-field{display:flex;flex-direction:column;gap:6px;min-width:0}
    .tm-settings-layout .tm-setting-label{display:flex;flex-direction:column;align-items:flex-start;gap:6px;font-weight:600;min-width:0;overflow-wrap:anywhere}
    .tm-settings-layout .tm-setting-label > span{min-width:0}
    .tm-settings-layout .tm-setting-checkbox{flex-direction:row;flex-wrap:nowrap;align-items:flex-start;gap:8px}
    .tm-settings-layout .tm-setting-checkbox > span{flex:1;min-width:0}
    .tm-settings-layout input:not([type="checkbox"]),.tm-settings-layout select{box-sizing:border-box;width:min(420px,100%);min-width:0;max-width:100%;min-height:36px;padding:7px 10px;border:1px solid var(--tm-theme-border);border-radius:8px;background:var(--tm-theme-surface);color:var(--tm-theme-text);font:inherit}
    .tm-settings-layout .tm-setting-checkbox input{appearance:auto;box-sizing:border-box;width:16px;height:16px;min-height:0;padding:0;margin:2px 0 0;flex:0 0 16px;accent-color:var(--tm-theme-primary)}
    .tm-settings-layout .tm-setting-controls p{margin:0;font-size:12px;line-height:1.5;color:var(--tm-theme-muted);overflow-wrap:anywhere}
    .tm-settings-layout .tm-setting-controls > button{align-self:flex-start;max-width:100%;white-space:normal;overflow-wrap:anywhere}
    .tm-settings-layout .tm-setting-controls > h5{margin:4px 0 0;font-size:13px;color:var(--tm-theme-text)}
    .tm-settings-layout .tm-inline-actions button{max-width:100%;white-space:normal;overflow-wrap:anywhere}
    .tm-settings-layout [hidden]{display:none !important}
    .tm-setting-controls label{display:flex;align-items:center;gap:8px;font-weight:600;flex-wrap:wrap}
			.tm-setting-controls option.tm-default-option{color:#5f6368}
    .tm-setting-controls p{margin:2px 0 0 0;font-size:12px;color:#5f6368}
    .tm-timezone-field,.tm-timezone-picker{display:flex;flex-direction:column;gap:6px;min-width:0;width:100%}
    .tm-timezone-field>span{font-weight:600}
    .tm-timezone-picker select[hidden],.tm-timezone-panel[hidden]{display:none!important}
    .tm-timezone-picker button{font:inherit;text-align:left;white-space:normal;overflow-wrap:anywhere;min-width:0}
    .tm-timezone-panel{padding:8px;border:1px solid var(--tm-theme-border);border-radius:8px;background:var(--tm-theme-surface);color:var(--tm-theme-text)}
    .tm-timezone-panel input{box-sizing:border-box;width:100%;margin-bottom:6px}
    .tm-timezone-list{max-height:240px;overflow:auto}
    .tm-timezone-list button{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;background:transparent;color:var(--tm-theme-text);border-radius:4px;padding:8px}
    .tm-timezone-list button:hover,.tm-timezone-list button.tm-timezone-active{background:var(--tm-theme-border)}
    .tm-timezone-list button[aria-selected="true"]{font-weight:700}
    .tm-timezone-offset{flex-shrink:0;padding:2px 4px;border:1px solid var(--tm-theme-border);border-radius:4px;font-size:.85em}
			.tm-logging-subgroup{border:1px solid #ececec;border-radius:10px;padding:10px 12px}
			.tm-logging-subgroup h5{margin:0 0 8px;font-size:12px;color:#3c4043}
			.tm-logging-subgroup-body{display:flex;flex-direction:column;gap:8px}
			.tm-log-preview{padding:8px 10px;border:1px dashed #d0d7de;border-radius:8px;background:#f8f9fa;font-family:monospace;font-size:12px;overflow-wrap:anywhere}
    .tm-setting-group{border-top:1px solid #ececec;padding-top:12px;margin-top:12px}
    .tm-setting-group:first-of-type{border-top:none;padding-top:0;margin-top:0}
    .tm-setting-group h4{margin:0 0 8px 0;font-size:13px;color:#3c4043}
    .tm-toggle-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
    .tm-toggle-row label{display:flex;align-items:center;gap:8px;font-weight:600}
    .tm-toggle-row p{margin:6px 0 0 0;font-size:12px;color:#5f6368}
    .tm-inline-actions{display:flex;gap:8px;flex-wrap:wrap}
    .tm-inline-actions button{padding:8px 12px;font-size:13px}
    .tm-summary-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
    .tm-summary-card{border-radius:10px;background:#f8f9fa;padding:10px 12px}
    .tm-summary-card strong{display:block;font-size:18px}
    .tm-summary-card span{font-size:12px;color:#5f6368}
    .tm-toolbar{display:flex;flex-direction:column;gap:10px;margin-bottom:12px}
    .tm-toolbar-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
    .tm-toolbar-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .tm-toolbar-group label{font-weight:600}
    .tm-toolbar-group select{padding:7px 10px;border:1px solid #d0d7de;border-radius:8px;background:#fff;color:inherit}
    .tm-toolbar-group input[type="search"]{padding:7px 10px;border:1px solid #d0d7de;border-radius:8px;background:#fff;color:inherit;min-width:220px}
    .tm-tag-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .tm-tag-group label{display:inline-flex;align-items:center;gap:6px;font-weight:500}
    .tm-counter{font-size:12px;color:#5f6368}
    .tm-list-empty{padding:18px 0;text-align:center;color:#5f6368}
    .tm-item-check{margin-top:2px}
    .tm-inline-note{font-size:12px;color:#5f6368}
    .tm-progress{height:4px;border-radius:999px;background:#e8f0fe;overflow:hidden;margin-top:8px}
    .tm-progress::before{content:"";display:block;width:45%;height:100%;border-radius:999px;background:#065fd4;animation:tm-progress-slide 1s ease-in-out infinite}
    .tm-progress[hidden]{display:none}
    @keyframes tm-progress-slide{0%{transform:translateX(-100%)}100%{transform:translateX(230%)}}
    .tm-result-panel{margin-top:10px;border-top:1px solid #ececec;padding-top:10px}
    .tm-result-panel details{border:1px solid #e5e5e5;border-radius:10px;padding:8px 10px;background:#fafafa}
    .tm-result-panel summary{cursor:pointer;font-weight:600}
    .tm-result-list{list-style:none;padding:0;margin:10px 0 0 0;display:flex;flex-direction:column;gap:8px}
    .tm-result-list li{padding:8px 10px;border:1px solid #ececec;border-radius:8px}
    .tm-result-outcome{font-weight:700}
    .tm-search-note{font-size:12px;color:#5f6368}
    .tm-regex-summary{display:flex;flex-direction:column;gap:8px}
    .tm-regex-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .tm-regex-match-list{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:6px}
    .tm-regex-match-list li{padding:6px 8px;border:1px solid #ececec;border-radius:8px}
    .tm-regex-bar{position:sticky;top:0;z-index:1;background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:12px 14px;margin-bottom:14px}
    .tm-regex-bar header{margin:0;font-size:16px;font-weight:700}
    .tm-regex-bar .row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
    .tm-regex-bar .controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .tm-regex-bar input,.tm-section input{padding:7px 10px;border:1px solid #d0d7de;border-radius:8px}
    .tm-banner{position:fixed;top:18px;right:18px;z-index:9999;max-width:min(420px,calc(100vw - 36px));background:#fff7e6;color:#3d2f00;border:1px solid #ffd27a;border-radius:14px;box-shadow:0 12px 24px rgba(0,0,0,.18);padding:14px 16px}
    .tm-banner strong{display:block;margin-bottom:6px}
    .tm-banner p{margin:0;font-size:13px;line-height:1.45}
    .tm-banner .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .tm-banner .actions button{padding:8px 12px;border:none;border-radius:8px;cursor:pointer;font-size:13px}
    .tm-banner .actions .primary{background:#065fd4;color:#fff}
    .tm-banner .actions .secondary{background:#fff;color:#3d2f00;border:1px solid #ffd27a}
    .tm-muted{font-size:12px;color:#5f6368}
    .tm-hide-channel{display:flex !important;align-items:center;gap:10px;color:#b3261e;font-weight:600}
    .tm-menu-script-mark{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;border-radius:4px;background:#b3261e;color:#fff;font-size:10px;font-weight:700;letter-spacing:0}
    .tm-hidden{display:none !important}
    .tm-block-placeholder-mode > :not(.tm-block-placeholder){display:none !important}
    .tm-block-placeholder-mode.tm-block-revealed > :not(.tm-block-placeholder){display:revert !important}
    .tm-block-placeholder-mode.tm-block-revealed > .tm-block-placeholder{display:none !important}
    .tm-block-placeholder{display:block;width:100%;box-sizing:border-box;padding:10px 12px;margin:6px 0;border:1px solid #d0d7de;border-radius:8px;background:#f1f3f4;color:#5f6368;font:inherit;text-align:left}
    button.tm-block-placeholder{cursor:pointer}
    button.tm-block-placeholder:hover{background:#e8eaed;color:#202124}
    @media (max-width: 640px){
      .tm-dialog{padding:18px}
      .tm-block-list li{flex-direction:column}
      .tm-block-list li button{align-self:flex-end}
      .tm-toolbar-row,.tm-toolbar-group{align-items:stretch}
      .tm-toolbar-group{flex-direction:column;align-items:flex-start}
      .tm-toolbar-group input[type="search"]{min-width:0;width:100%}
      .tm-banner{left:12px;right:12px;top:auto;bottom:72px;max-width:none}
    }
    @media (prefers-color-scheme: dark){
      .tm-dialog{background:#1f1f1f;color:#fff}
      .tm-dialog button.secondary{background:#333;color:#fff}
      .tm-dialog button.danger{background:#b3261e;color:#fff}
      .tm-section,.tm-regex-bar{background:#1f1f1f;border-color:#444}
      .tm-settings-intro,.tm-settings-list > .tm-setting-group{border-color:#333}
      .tm-setting-group{border-color:#333}
      .tm-setting-group h4{color:#e8eaed}
				.tm-logging-subgroup,.tm-log-preview{border-color:#444}
				.tm-logging-subgroup h5{color:#e8eaed}
				.tm-log-preview{background:#2a2a2a}
      .tm-summary-card{background:#2a2a2a}
      .tm-block-list li{border-color:#333}
      .tm-block-meta,.tm-toggle-row p,.tm-summary-card span,.tm-muted,.tm-inline-note,.tm-search-note{color:#c7c7c7}
      .tm-counter,.tm-list-empty{color:#c7c7c7}
      .tm-badge{background:#303134;color:#f1f3f4}
      .tm-badge.handle-only{background:#4b3900;color:#ffd76a}
      .tm-badge.paired{background:#143823;color:#87d7a6}
      .tm-badge.stale{background:#4b2c00;color:#ffbe76}
      .tm-badge.mismatch{background:#4a1e1e;color:#ff8a80}
      .tm-badge.unverified{background:#2e2559;color:#c7b9ff}
      .tm-badge.ucid{background:#16325c;color:#9bc2ff}
      .tm-banner{background:#2a2416;color:#ffe8ad;border-color:#8e6c25}
      .tm-banner .actions .secondary{background:#2a2416;color:#ffe8ad;border-color:#8e6c25}
      .tm-result-panel details,.tm-regex-match-list li{background:#2a2a2a;border-color:#444}
      .tm-result-list li{border-color:#444}
      .tm-block-placeholder{background:#2a2a2a;color:#c7c7c7;border-color:#555}
      button.tm-block-placeholder:hover{background:#333;color:#fff}
      .tm-regex-bar input,.tm-section input,.tm-toolbar-group select,.tm-toolbar-group input[type="search"]{background:#111;color:#fff;border-color:#555}
    }
			:root.tm-theme-dark{--tm-theme-background:#111;--tm-theme-surface:#1f1f1f;--tm-theme-text:#fff;--tm-theme-muted:#c7c7c7;--tm-theme-border:#444;--tm-theme-primary:#3ea6ff;--tm-theme-danger:#ff8a80}
			:root.tm-theme-light,:root.tm-theme-custom{color-scheme:light}
			:root.tm-theme-dark{color-scheme:dark}
			.tm-theme-light .tm-dialog,.tm-theme-dark .tm-dialog,.tm-theme-custom .tm-dialog,.tm-theme-light .tm-section,.tm-theme-dark .tm-section,.tm-theme-custom .tm-section,.tm-theme-light .tm-regex-bar,.tm-theme-dark .tm-regex-bar,.tm-theme-custom .tm-regex-bar{background:var(--tm-theme-surface);color:var(--tm-theme-text);border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-dialog button.primary,.tm-theme-dark .tm-dialog button.primary,.tm-theme-custom .tm-dialog button.primary,.tm-theme-light .tm-banner .actions .primary,.tm-theme-dark .tm-banner .actions .primary,.tm-theme-custom .tm-banner .actions .primary{background:var(--tm-theme-primary);color:#fff}
			.tm-theme-light .tm-dialog button.secondary,.tm-theme-dark .tm-dialog button.secondary,.tm-theme-custom .tm-dialog button.secondary{background:var(--tm-theme-background);color:var(--tm-theme-text)}
			.tm-theme-light .tm-dialog button.danger,.tm-theme-dark .tm-dialog button.danger,.tm-theme-custom .tm-dialog button.danger,.tm-theme-light .tm-block-list li button,.tm-theme-dark .tm-block-list li button,.tm-theme-custom .tm-block-list li button{background:var(--tm-theme-danger);color:#fff}
			.tm-theme-light .tm-settings-intro,.tm-theme-dark .tm-settings-intro,.tm-theme-custom .tm-settings-intro,.tm-theme-light .tm-settings-list > .tm-setting-group,.tm-theme-dark .tm-settings-list > .tm-setting-group,.tm-theme-custom .tm-settings-list > .tm-setting-group,.tm-theme-light .tm-block-list li,.tm-theme-dark .tm-block-list li,.tm-theme-custom .tm-block-list li{border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-setting-group h4,.tm-theme-dark .tm-setting-group h4,.tm-theme-custom .tm-setting-group h4{color:var(--tm-theme-text)}
			.tm-theme-light .tm-logging-subgroup,.tm-theme-dark .tm-logging-subgroup,.tm-theme-custom .tm-logging-subgroup,.tm-theme-light .tm-log-preview,.tm-theme-dark .tm-log-preview,.tm-theme-custom .tm-log-preview{border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-logging-subgroup h5,.tm-theme-dark .tm-logging-subgroup h5,.tm-theme-custom .tm-logging-subgroup h5{color:var(--tm-theme-text)}
			.tm-theme-light .tm-log-preview,.tm-theme-dark .tm-log-preview,.tm-theme-custom .tm-log-preview{background:var(--tm-theme-background);color:var(--tm-theme-text)}
			.tm-theme-light .tm-block-meta,.tm-theme-dark .tm-block-meta,.tm-theme-custom .tm-block-meta,.tm-theme-light .tm-toggle-row p,.tm-theme-dark .tm-toggle-row p,.tm-theme-custom .tm-toggle-row p,.tm-theme-light .tm-summary-card span,.tm-theme-dark .tm-summary-card span,.tm-theme-custom .tm-summary-card span,.tm-theme-light .tm-muted,.tm-theme-dark .tm-muted,.tm-theme-custom .tm-muted,.tm-theme-light .tm-inline-note,.tm-theme-dark .tm-inline-note,.tm-theme-custom .tm-inline-note,.tm-theme-light .tm-search-note,.tm-theme-dark .tm-search-note,.tm-theme-custom .tm-search-note,.tm-theme-light .tm-counter,.tm-theme-dark .tm-counter,.tm-theme-custom .tm-counter{color:var(--tm-theme-muted)}
			.tm-theme-light .tm-summary-card,.tm-theme-dark .tm-summary-card,.tm-theme-custom .tm-summary-card,.tm-theme-light .tm-result-panel details,.tm-theme-dark .tm-result-panel details,.tm-theme-custom .tm-result-panel details,.tm-theme-light .tm-regex-match-list li,.tm-theme-dark .tm-regex-match-list li,.tm-theme-custom .tm-regex-match-list li{background:var(--tm-theme-background);border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-regex-bar input,.tm-theme-dark .tm-regex-bar input,.tm-theme-custom .tm-regex-bar input,.tm-theme-light .tm-section input,.tm-theme-dark .tm-section input,.tm-theme-custom .tm-section input,.tm-theme-light .tm-toolbar-group select,.tm-theme-dark .tm-toolbar-group select,.tm-theme-custom .tm-toolbar-group select,.tm-theme-light .tm-toolbar-group input[type="search"],.tm-theme-dark .tm-toolbar-group input[type="search"],.tm-theme-custom .tm-toolbar-group input[type="search"]{background:var(--tm-theme-surface);color:var(--tm-theme-text);border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-setting-controls option.tm-default-option,.tm-theme-dark .tm-setting-controls option.tm-default-option,.tm-theme-custom .tm-setting-controls option.tm-default-option{color:var(--tm-theme-muted)}
			.tm-theme-light .tm-banner,.tm-theme-dark .tm-banner,.tm-theme-custom .tm-banner{background:var(--tm-theme-surface);color:var(--tm-theme-text);border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-block-placeholder,.tm-theme-dark .tm-block-placeholder,.tm-theme-custom .tm-block-placeholder{background:var(--tm-theme-background);color:var(--tm-theme-muted);border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-badge,.tm-theme-dark .tm-badge,.tm-theme-custom .tm-badge,.tm-theme-light .tm-result-list li,.tm-theme-dark .tm-result-list li,.tm-theme-custom .tm-result-list li{background:var(--tm-theme-background);color:var(--tm-theme-text);border-color:var(--tm-theme-border)}
			.tm-theme-light .tm-banner .actions .secondary,.tm-theme-dark .tm-banner .actions .secondary,.tm-theme-custom .tm-banner .actions .secondary{background:var(--tm-theme-surface);color:var(--tm-theme-text);border-color:var(--tm-theme-border)}
  `;
	if (!document.querySelector('#yt-comment-blocker-styles')) document.head.appendChild(style);

