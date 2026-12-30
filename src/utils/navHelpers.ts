export function getActiveSidebarKey(
  activeTab: string,
  subSection: string | null | undefined
): string {
  if (subSection && subSection.trim()) {
    return `sub:${subSection.trim()}`;
  }
  return `tab:${activeTab}`;
}

export function isNavItemActive(
  activeKey: string,
  itemKey: string
): boolean {
  return activeKey === itemKey;
}
