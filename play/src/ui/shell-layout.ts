export type PrepTab = 'formation' | 'loadout' | 'skill-shop';
export type ShellScreen = 'opening' | 'choose-enemy' | 'battle' | 'preparation' | 'run-end';
export type ShellWindowKey = 'opening' | PrepTab | 'run-end';

export interface PrepNavItem {
  id: PrepTab;
  label: string;
  title: string;
  windowId: string;
}

export const PREP_NAV_ITEMS: readonly PrepNavItem[] = [
  {
    id: 'formation',
    label: '布局',
    title: '在背景战场调整站位，选择本轮对手并开战',
    windowId: 'game-window-formation',
  },
  {
    id: 'loadout',
    label: '装配',
    title: '查看独立天赋与 4 个装配槽；点技能或状态标签看详情',
    windowId: 'game-window-loadout',
  },
  {
    id: 'skill-shop',
    label: '商店',
    title: '技能与新英雄共用 4 格货架；买技能时直接点选目标槽位',
    windowId: 'game-window-shop',
  },
];

export interface ShellPresentation {
  activeWindow: ShellWindowKey | null;
  bottomNavVisible: boolean;
  formationInteractive: boolean;
  battleInProgress: boolean;
}

export function shellPresentationFor(input: {
  screen: ShellScreen;
  prepTab: PrepTab;
  battleActive: boolean;
}): ShellPresentation {
  const battleInProgress = input.battleActive || input.screen === 'battle';
  if (battleInProgress) {
    return {
      activeWindow: null,
      bottomNavVisible: false,
      formationInteractive: false,
      battleInProgress: true,
    };
  }
  if (input.screen === 'opening') {
    return {
      activeWindow: 'opening',
      bottomNavVisible: false,
      formationInteractive: false,
      battleInProgress: false,
    };
  }
  if (input.screen === 'run-end') {
    return {
      activeWindow: 'run-end',
      bottomNavVisible: false,
      formationInteractive: false,
      battleInProgress: false,
    };
  }
  return {
    activeWindow: input.prepTab,
    bottomNavVisible: true,
    formationInteractive: input.prepTab === 'formation',
    battleInProgress: false,
  };
}
