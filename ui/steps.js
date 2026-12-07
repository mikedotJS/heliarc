// one line per browser tool call, in plain words: the steps of "Ask Heliarc" (ask.html) and the journal of a mission (mission.html)
window.host = u => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return String(u || 'a page').slice(0, 40) } }
window.cut = (s, n = 36) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s }
// one line per tool call, in plain words
window.LABEL = {
  open_tab: i => `Open ${host(i.url)}`, navigate: i => `Go to ${host(i.url)}`, switch_tab: () => 'Switch tab', close_tab: () => 'Close a tab', list_tabs: () => 'Look at your tabs', list_spaces: () => 'Look at your spaces',
  history: i => ({ back: 'Go back', forward: 'Go forward', reload: 'Reload the page' })[i.action], read_page: () => 'Read the page', screenshot: () => 'Look at the page', scroll: () => 'Scroll',
  click: i => i.text ? `Click “${cut(i.text)}”` : 'Click on the page', type: i => `Type “${cut(i.value, 24)}”${i.submit ? ' and press Enter' : ''}`, press_key: i => `Press ${i.key}`, wait_for: () => 'Wait for the page', select_option: i => `Choose “${cut(i.option, 24)}”`,
  organize_tab: i => ({ pin: 'Pin the tab', unpin: 'Unpin the tab', favorite: 'Make it a favorite', unfavorite: 'Remove it from favorites', sleep: 'Put the tab to sleep', move_to_space: `Move it to ${i.arg}`, move_to_folder: `Put it in “${cut(i.arg, 24)}”` })[i.action],
  list_folders: () => 'Look at your folders', organize_folder: i => i.action === 'delete' ? 'Delete a folder' : `Rename a folder to “${cut(i.arg, 24)}”`,
  search_history: () => 'Search your history', list_downloads: () => 'Look at your downloads',
  list_console_messages: () => 'Read the console', list_network_requests: () => 'Look at the network requests', get_network_request: () => 'Open a network request', evaluate_script: () => 'Run a script on the page', inspect_element: () => 'Inspect an element', list_storage: i => `Look at the ${i.kind === 'cookies' ? 'cookies' : 'saved data'}`, edit_storage: i => `Change the ${i.kind === 'cookies' ? 'cookies' : 'saved data'}`, emulate: () => 'Change the device view', performance_report: () => 'Measure the page speed', open_devtools: () => 'Open DevTools',
}
window.label = s => (LABEL[s.name]?.(s.input || {}) ?? s.name.replace(/_/g, ' '))
