const TAB_GROUP_NAME_LIMIT = 40;

function cleanGroupName(value) {
  return typeof value === 'string' ? value.trim().slice(0, TAB_GROUP_NAME_LIMIT) : '';
}

function readTabOrganization(tab) {
  if (tab.pinned === true) return { pinned: true };
  const group = tab.group;
  const name = cleanGroupName(group?.name);
  if (!name || typeof group.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(group.id)) return {};
  return { group: { id: group.id, name, collapsed: group.collapsed === true } };
}

function updateTabGroup(tabs, id, patch) {
  let changed = false;
  for (const tab of tabs.values()) {
    if (tab.group?.id !== id) continue;
    tab.group = { ...tab.group, ...patch };
    changed = true;
  }
  return changed;
}

function orderTabs(tabs, entries = [...tabs.values()]) {
  const pinned = [];
  const regular = [];
  const groups = new Map();
  for (const tab of entries) {
    if (tab.pinned) {
      pinned.push(tab);
    } else if (tab.group) {
      const id = tab.group.id;
      if (!groups.has(id)) {
        groups.set(id, []);
        regular.push(groups.get(id));
      }
      groups.get(id).push(tab);
    } else {
      regular.push(tab);
    }
  }
  tabs.clear();
  for (const tab of pinned.concat(regular.flat())) tabs.set(tab.id, tab);
}

// Prefer the next visible neighbour, then the previous one. Only expand a
// collapsed group when there are no other visible tabs left.
function neighbourOnClose(tabs, id) {
  let previous;
  let passed = false;
  for (const tab of tabs.values()) {
    if (tab.id === id) passed = true;
    else if (!tab.group?.collapsed) {
      if (passed) return tab;
      previous = tab;
    }
  }
  return previous || [...tabs.values()].find(tab => tab.id !== id);
}

function settingsTab(tabs) {
  return [...tabs.values()].find(item => item.kind === 'internal' && item.page === 'settings');
}

module.exports = { settingsTab, neighbourOnClose, TAB_GROUP_NAME_LIMIT, cleanGroupName, orderTabs, readTabOrganization, updateTabGroup };
