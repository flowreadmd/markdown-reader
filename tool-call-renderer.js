import { t } from './i18n.js';

const TOOL_LABELS = {
  list_dir: 'toolListDir',
  run_command: 'toolRunCommand',
  delegate_subagent: 'toolDelegateSubagent',
  grep_content: 'toolSearchSource',
  read_file: 'toolReadFile',
  glob_path: 'toolFindFiles',
  apply_patch: 'toolEditFile',
  write_file: 'toolEditFile',
  edit_file: 'toolEditFile',
  run_tests: 'toolRunTests'
};

export function renderToolCall(raw, hintedName = '') {
  const parsed = parseToolCall(raw, hintedName);
  if (!parsed) return null;
  const title = t(TOOL_LABELS[parsed.name] || 'toolCall');
  const rows = Object.entries(parsed.arguments)
    .map(([key, value]) => renderArgument(key, value))
    .join('');
  return `<section class="tool-call-card" data-tool-name="${escapeAttribute(parsed.name)}" data-tool-raw="${escapeAttribute(raw)}" aria-label="${escapeAttribute(title)}">
    <header class="tool-call-header">
      <div class="tool-call-heading">
        <span class="tool-call-icon" aria-hidden="true">⌁</span>
        <div><strong>${escapeHtml(title)}</strong><code>${escapeHtml(parsed.name)}</code></div>
      </div>
      <button class="tool-call-action tool-call-raw-toggle" type="button" aria-expanded="false">${escapeHtml(t('toolViewRaw'))}</button>
    </header>
    <div class="tool-call-arguments">${rows || `<div class="tool-call-empty">${escapeHtml(t('toolNoArguments'))}</div>`}</div>
    <div class="tool-call-raw" hidden>
      <pre><code>${escapeHtml(raw)}</code></pre>
      <button class="tool-call-copy" type="button">${escapeHtml(t('toolCopyRequest'))}</button>
    </div>
  </section>`;
}

function parseToolCall(raw, hintedName = '') {
  const source = String(raw || '').trim();
  if (isToolName(hintedName)) {
    const argumentsValue = parseObject(source);
    if (argumentsValue) {
      return { name: hintedName, arguments: argumentsValue };
    }
  }
  const lines = source.split(/\r?\n/);
  const first = lines[0]?.trim() || '';
  if (/^[A-Za-z_][\w.-]*$/.test(first) && lines.length > 1) {
    const argumentsValue = parseObject(lines.slice(1).join('\n'));
    if (argumentsValue) return { name: first, arguments: argumentsValue };
  }
  const envelope = parseObject(source);
  if (!envelope) return null;
  const name = envelope.name || envelope.tool || envelope.tool_name || envelope.function;
  const args = envelope.arguments ?? envelope.parameters ?? envelope.args ?? envelope.input;
  if (!/^[A-Za-z_][\w.-]*$/.test(String(name || '')) || !isObject(args)) return null;
  return { name: String(name), arguments: args };
}

function isToolName(value) {
  if (!/^[A-Za-z_][\w.-]*$/.test(value)) return false;
  if (Object.prototype.hasOwnProperty.call(TOOL_LABELS, value)) return true;
  return /^(?:run|list|read|write|apply|edit|grep|glob|delegate|search|find|create|update|delete|move|copy|execute|inspect|scan|open|close|start|stop)_/.test(value);
}

function parseObject(value) {
  try {
    const parsed = JSON.parse(value);
    return isObject(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function renderArgument(key, value) {
  const formatted = formatValue(value);
  const long = formatted.text.length > 180 || formatted.multiline;
  const body = long
    ? `<details class="tool-call-value-details"><summary>${escapeHtml(preview(formatted.text))}</summary><pre class="tool-call-value">${escapeHtml(formatted.text)}</pre></details>`
    : `<span class="tool-call-value">${escapeHtml(formatted.text)}</span>`;
  return `<div class="tool-call-row"><span class="tool-call-key">${escapeHtml(key)}</span><span class="tool-call-separator">:</span>${body}</div>`;
}

function formatValue(value) {
  if (typeof value === 'string') {
    return { text: value.replace(/\\n/g, '\n'), multiline: value.includes('\n') || value.includes('\\n') };
  }
  if (value === null) return { text: 'null', multiline: false };
  if (typeof value === 'object') return { text: JSON.stringify(value, null, 2), multiline: true };
  return { text: String(value), multiline: false };
}

function preview(value) {
  return value.replace(/\s+/g, ' ').slice(0, 180) + (value.length > 180 ? '…' : '');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[char]));
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, '&#096;');
}
