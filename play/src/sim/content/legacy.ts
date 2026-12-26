export const BASELINE_HEROES = [
  {
    "id": "h1",
    "hp": 300,
    "atk": 13,
    "range": 1,
    "rate": 16,
    "talent": "t1"
  },
  {
    "id": "h2",
    "hp": 184,
    "atk": 11,
    "range": 4,
    "rate": 18,
    "talent": "t2"
  },
  {
    "id": "h3",
    "hp": 168,
    "atk": 8,
    "range": 3,
    "rate": 14,
    "talent": "t3"
  },
  {
    "id": "h4",
    "hp": 340,
    "atk": 9,
    "range": 1,
    "rate": 13,
    "talent": "t4"
  }
] as const;
export const BASELINE_TALENTS = {
  "t1": {
    "id": "t1",
    "dmg": 22,
    "cd": 5,
    "cost": 3,
    "castTime": 0,
    "defaultPolicy": "always",
    "fx": "slash",
    "effects": [
      {
        "type": "damage"
      }
    ]
  },
  "t2": {
    "id": "t2",
    "dmg": 19,
    "cd": 4,
    "cost": 3,
    "castTime": 0,
    "defaultPolicy": "always",
    "fx": "bolt",
    "effects": [
      {
        "type": "damage"
      }
    ]
  },
  "t3": {
    "id": "t3",
    "dmg": 30,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "defaultPolicy": "always",
    "fx": "lightning",
    "effects": [
      {
        "type": "damage"
      }
    ]
  },
  "t4": {
    "id": "t4",
    "dmg": 18,
    "cd": 6,
    "cost": 3,
    "castTime": 0,
    "defaultPolicy": "always",
    "fx": "spikes",
    "effects": [
      {
        "type": "damage",
        "aoe": true
      }
    ]
  }
} as const;
export const BASELINE_SHOP_SKILLS = {
  "zone": {
    "id": "zone",
    "dmg": 8,
    "cd": 6,
    "cost": 3,
    "castTime": 0,
    "defaultPolicy": "night_shadow",
    "fx": "flame",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 10
      }
    ]
  },
  "mark": {
    "id": "mark",
    "dmg": 9,
    "cd": 5,
    "cost": 3,
    "castTime": 0,
    "defaultPolicy": "in_zone",
    "fx": "bolt",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "exposed",
        "ticks": 8
      }
    ]
  },
  "shift": {
    "id": "shift",
    "dmg": 7,
    "cd": 6,
    "cost": 3,
    "castTime": 0,
    "defaultPolicy": "has_mark",
    "fx": "lightning",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "displace",
        "n": 1
      },
      {
        "type": "gauge_shift",
        "gauge": -6
      }
    ]
  }
} as const;
export const BASELINE_LOADOUT = [
  "zone",
  "mark",
  "shift"
] as const;
export const BASELINE_BUILDS = {
  "全前排 0000": [
    {
      "row": 0,
      "col": 2,
      "policy": "always"
    },
    {
      "row": 0,
      "col": 3,
      "policy": "night_shadow"
    },
    {
      "row": 0,
      "col": 4,
      "policy": "peril"
    },
    {
      "row": 0,
      "col": 5,
      "policy": "always"
    }
  ],
  "2前2后 0110": [
    {
      "row": 0,
      "col": 2,
      "policy": "always"
    },
    {
      "row": 1,
      "col": 3,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 4,
      "policy": "peril"
    },
    {
      "row": 0,
      "col": 5,
      "policy": "always"
    }
  ],
  "全后排 1111": [
    {
      "row": 1,
      "col": 2,
      "policy": "always"
    },
    {
      "row": 1,
      "col": 3,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 4,
      "policy": "peril"
    },
    {
      "row": 1,
      "col": 5,
      "policy": "always"
    }
  ]
} as const;
export const BASELINE_COLUMN_BUILDS = {
  "居中 2345": [
    {
      "row": 0,
      "col": 2,
      "policy": "always"
    },
    {
      "row": 1,
      "col": 3,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 4,
      "policy": "peril"
    },
    {
      "row": 0,
      "col": 5,
      "policy": "always"
    }
  ],
  "左压 0123": [
    {
      "row": 0,
      "col": 0,
      "policy": "always"
    },
    {
      "row": 1,
      "col": 1,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 2,
      "policy": "peril"
    },
    {
      "row": 0,
      "col": 3,
      "policy": "always"
    }
  ],
  "右压 5678": [
    {
      "row": 0,
      "col": 5,
      "policy": "always"
    },
    {
      "row": 1,
      "col": 6,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 7,
      "policy": "peril"
    },
    {
      "row": 0,
      "col": 8,
      "policy": "always"
    }
  ],
  "分散 0246": [
    {
      "row": 0,
      "col": 0,
      "policy": "always"
    },
    {
      "row": 1,
      "col": 2,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 4,
      "policy": "peril"
    },
    {
      "row": 0,
      "col": 6,
      "policy": "always"
    }
  ]
} as const;
export const BASELINE_ENEMY_ARCHETYPES = {
  "密集前压": [
    {
      "row": 0,
      "col": 3,
      "policy": "always"
    },
    {
      "row": 0,
      "col": 4,
      "policy": "always"
    },
    {
      "row": 0,
      "col": 5,
      "policy": "always"
    },
    {
      "row": 0,
      "col": 6,
      "policy": "always"
    }
  ],
  "分散后排": [
    {
      "row": 1,
      "col": 0,
      "policy": "peril"
    },
    {
      "row": 1,
      "col": 2,
      "policy": "peril"
    },
    {
      "row": 1,
      "col": 6,
      "policy": "peril"
    },
    {
      "row": 1,
      "col": 8,
      "policy": "peril"
    }
  ],
  "反制蓄力": [
    {
      "row": 0,
      "col": 2,
      "policy": "peril"
    },
    {
      "row": 1,
      "col": 3,
      "policy": "peril"
    },
    {
      "row": 1,
      "col": 4,
      "policy": "peril"
    },
    {
      "row": 0,
      "col": 5,
      "policy": "peril"
    }
  ],
  "相位兑现": [
    {
      "row": 0,
      "col": 2,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 3,
      "policy": "night_shadow"
    },
    {
      "row": 1,
      "col": 4,
      "policy": "night_shadow"
    },
    {
      "row": 0,
      "col": 5,
      "policy": "night_shadow"
    }
  ]
} as const;
export const BASELINE_SEEDS = [
  13,
  7932,
  15851,
  23770,
  31689,
  39608,
  47527,
  55446,
  63365,
  71284,
  79203,
  87122,
  95041,
  102960,
  110879,
  118798,
  126717,
  134636,
  142555,
  150474,
  158393,
  166312,
  174231,
  182150,
  190069,
  197988,
  205907,
  213826,
  221745,
  229664
] as const;
export const P_MIX = [
  "always",
  "night_shadow",
  "peril",
  "always"
] as const;
export const LEGACY_SKILLS = [
  {
    "id": "sk_f01_guard",
    "displayName": "中转护送",
    "dmg": 9,
    "cd": 6,
    "cost": 4,
    "castTime": 1,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 2
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage",
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      },
      {
        "type": "displace",
        "n": 1,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 2
          },
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "peril",
    "describe": "反制档（自身 HP < 50% 或读到敌方蓄力），吟唱 1 tick；批级以自身格 2 格内 1 环中血量最低的 1 名友方为目标 → 伤害成员覆盖为粘滞敌方单体 9 点；位移成员覆盖为同 1 名友方沿六邻域推 1 格；耗能量 4、间隔 6 tick。",
    "presentation": {
      "fx": "guard"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f01_ledger",
    "displayName": "账页清算",
    "dmg": 10,
    "cd": 6,
    "cost": 3,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "lowest_hp_percent",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "ledger",
        "ticks": 8
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 10
      }
    ],
    "defaultPolicy": "on_kill",
    "describe": "兑现档事件谓词（近 3 tick 内本方由该单位完成击杀），批级取粘滞目标 1 环内血量最低的最多 2 名敌方 → 按定义序对命中集各造成 10 点折价伤害、挂 8 tick ledger 标记、写 10 tick 的 1 环格域；耗能量 3、间隔 6 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f01_vigil",
    "displayName": "值夜封缄",
    "dmg": 0,
    "cd": 6,
    "cost": 3,
    "castTime": 2,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": [
      {
        "type": "mark",
        "category": "vigil",
        "ticks": 8
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "night_shadow",
    "describe": "兑现档（夜相位且影辉 ≥ 3），吟唱 2 tick，归零的 tick 边界结算；批级取自身格 3 格内 3 环中血量最低的 1 名友方 → 挂 8 tick vigil 标记；量表成员覆盖为粘滞敌方单体 −6 量表；耗能量 3、间隔 6 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f01_reclaim",
    "displayName": "账页回收",
    "dmg": 8,
    "cd": 5,
    "cost": 3,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": 4,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 2
          },
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "in_zone",
    "describe": "兑现档（粘滞目标处于格域内），批级取粘滞目标 1 环内 1 名敌方 → 造成 8 点折价伤害；量表成员覆盖为自身格 2 格内血量最低的 1 名友方 +4 量表；耗能量 3、间隔 5 tick。",
    "presentation": {
      "fx": "flame"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f02_courier",
    "displayName": "灾祸快递",
    "dmg": 7,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 2
      },
      "pick": "nearest",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "displace",
        "n": 1
      },
      {
        "type": "damage",
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "distance_band",
    "describe": "兑现档（粘滞目标格距落在 2–4 带内），批级取目标 2 格内最近的 1 名敌方 → 按定义序沿六邻域推 1 格（边界写入）；伤害成员覆盖为粘滞敌方单体 7 点；耗能量 4、间隔 7 tick。",
    "presentation": {
      "fx": "flame"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f02_hunt",
    "displayName": "围猎指挥部",
    "dmg": 11,
    "cd": 8,
    "cost": 5,
    "castTime": 1,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "lowest_hp_percent",
      "limit": 3
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "quarry",
        "ticks": 8
      }
    ],
    "defaultPolicy": "surrounded",
    "describe": "兑现档（粘滞目标六邻域内 ≥ 2 名己方存活，即合围），吟唱 1 tick，归零的 tick 边界结算；批级取目标 1 环内血量最低的最多 3 名敌方 → 11 点按 3 命中折价、每格 4 点伤害，挂 8 tick quarry 标记；耗能量 5、间隔 8 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f02_pincer",
    "displayName": "收网追猎",
    "dmg": 9,
    "cd": 6,
    "cost": 3,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 8
      }
    ],
    "defaultPolicy": "target_displaced",
    "describe": "兑现档（粘滞目标近 3 tick 内被位移过），批级取目标 1 格内 1 名敌方 → 造成 9 点伤害；量表成员覆盖为粘滞敌方单体 −6 量表；写 8 tick 的 1 环格域；耗能量 3、间隔 6 tick。",
    "presentation": {
      "fx": "lightning"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f04_courier",
    "displayName": "时空行商",
    "dmg": 10,
    "cd": 10,
    "cost": 6,
    "castTime": 2,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "lease",
        "ticks": 10
      }
    ],
    "defaultPolicy": "enemy_charging",
    "describe": "兑现档（读到敌方蓄力预告，即借款可期），吟唱 2 tick，归零的 tick 边界按定义序结算；批级取粘滞敌方单体 → 造成 10 点伤害并挂 10 tick lease 借约；耗能量 6、间隔 10 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f04_broker",
    "displayName": "命运掮客",
    "dmg": 11,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "highest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": [
      {
        "type": "gauge_shift",
        "gauge": 5
      },
      {
        "type": "damage",
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "has_status",
    "describe": "兑现档（粘滞目标身上有存活状态，即有借约可换），批级取自身 3 格内血量最高的 1 名友方 → +5 量表；伤害成员覆盖为粘滞敌方单体 11 点（批级命中集不变，只改写入对象）；耗能量 4、间隔 7 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f04_pawn",
    "displayName": "当铺大盗",
    "dmg": 9,
    "cd": 8,
    "cost": 5,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "debt",
        "ticks": 8
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "has_status",
    "describe": "兑现档（粘滞目标身上有存活状态，即有期持有），批级取粘滞敌方单体 → 造成 9 点伤害、挂 8 tick debt 借约并登记 −6 量表归还；量表成员覆盖为粘滞敌方单体（只收窄）；借约到期由 StatusDef.trigger=on_expire 归还（登记，边界落账）；耗能量 5、间隔 8 tick。",
    "presentation": {
      "fx": "flame"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f05_broker",
    "displayName": "知识掮客",
    "dmg": 8,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "highest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": [
      {
        "type": "gauge_shift",
        "gauge": 6
      },
      {
        "type": "damage",
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "in_zone",
    "describe": "兑现档（粘滞目标处于格域内），批级取自身格 3 格内血量最高的 1 名友方 → +6 量表；伤害成员覆盖为粘滞敌方单体 8 点；耗能量 4、间隔 7 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f05_factory",
    "displayName": "完美工厂",
    "dmg": 14,
    "cd": 8,
    "cost": 5,
    "castTime": 1,
    "target": {
      "side": "enemy",
      "area": {
        "center": "self",
        "n": 4
      },
      "pick": "nearest",
      "limit": 3
    },
    "shape": "line",
    "axis": "r",
    "length": 4,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 8
      }
    ],
    "defaultPolicy": "facing_is",
    "describe": "兑现档（施法者 → 粘滞目标的 cube 主轴恒定，即共线），吟唱 1 tick，归零的 tick 边界结算；批级取自身 4 格内、r 主轴线长 4 格上最近的至多 3 名敌方 → 14 点按 3 命中折价、每格 5 点伤害；写 8 tick 的 1 环格域；耗能量 5、间隔 8 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f03_court",
    "displayName": "秩序法庭",
    "dmg": 11,
    "cd": 9,
    "cost": 5,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "ban",
        "ticks": 10
      }
    ],
    "defaultPolicy": "enemy_charging",
    "describe": "兑现档（读到敌方蓄力，即按情报立禁），批级取粘滞敌方单体 → 造成 11 点伤害并挂 10 tick ban 禁令；耗能量 5、间隔 9 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f03_hack",
    "displayName": "秩序黑客",
    "dmg": 9,
    "cd": 8,
    "cost": 4,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "nearest",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      },
      {
        "type": "mark",
        "category": "hack",
        "ticks": 6
      }
    ],
    "defaultPolicy": "has_category",
    "describe": "兑现档（粘滞目标带类别禁令，即有对象可扭曲），批级取目标 1 环内最近的最多 2 名敌方 → 9 点按 2 命中折价、每格 5 点伤害并挂 6 tick hack 标记；量表成员覆盖为粘滞敌方单体 −6 量表（只收窄不扩张）；耗能量 4、间隔 8 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f05_appraise",
    "displayName": "估价师",
    "dmg": 10,
    "cd": 6,
    "cost": 4,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "lowest_hp_percent",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": -8,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      },
      {
        "type": "mark",
        "category": "appraise",
        "ticks": 6
      }
    ],
    "defaultPolicy": "meter_compare",
    "describe": "兑现档（粘滞目标量表 ≥ 40），批级取目标 1 环内血量最低的最多 2 名敌方 → 10 点按 2 命中折价、每格 5 点伤害；量表成员覆盖为粘滞敌方单体 −8 量表；挂 6 tick appraise 标记；耗能量 4、间隔 6 tick。",
    "presentation": {
      "fx": "flame"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f06_starbet",
    "displayName": "星轨庄家",
    "dmg": 14,
    "cd": 9,
    "cost": 5,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "displace",
        "n": 1
      }
    ],
    "defaultPolicy": "hp_percent",
    "describe": "兑现档（粘滞目标血量比 < 50%，押极开门），批级取粘滞敌方单体 → 造成 14 点伤害并沿六邻域推 1 格开门；耗能量 5、间隔 9 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f07_pharmacy",
    "displayName": "月圆药房",
    "dmg": 0,
    "cd": 8,
    "cost": 4,
    "castTime": 1,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": [
      {
        "type": "gauge_shift",
        "gauge": 6
      },
      {
        "type": "mark",
        "category": "dawn",
        "ticks": 10
      }
    ],
    "defaultPolicy": "hp_percent",
    "describe": "兑现档（粘滞目标血量比 < 50%，有血可养），吟唱 1 tick 成熟；批级取自身 3 格内 3 环中血量最低的 1 名友方 → +6 量表并挂 10 tick dawn 预服标记；标记到期按 StatusDef.trigger=on_expire 落全效（登记，边界落账）；耗能量 4、间隔 8 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f07_growth",
    "displayName": "大地农会",
    "dmg": 0,
    "cd": 7,
    "cost": 3,
    "castTime": 0,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": [
      {
        "type": "mark",
        "category": "root",
        "ticks": 8
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 8
      }
    ],
    "defaultPolicy": "hp_percent",
    "describe": "兑现档（粘滞目标血量比 < 50%，逐 tick 成长），批级取自身 3 格内血量最低的 1 名友方 → 挂 8 tick root 成长标记（逐 tick 累积、maxStacks 3）并写 8 tick 的 1 环格域；层满按 StatusDef.trigger=on_tick 落账（登记）；耗能量 3、间隔 7 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f08_pipeline",
    "displayName": "天灾流水线",
    "dmg": 13,
    "cd": 9,
    "cost": 5,
    "castTime": 1,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "nearest",
      "limit": 3
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 6
      },
      {
        "type": "displace",
        "n": 1
      }
    ],
    "defaultPolicy": "facing_is",
    "describe": "兑现档（施法者 → 粘滞目标共线，即主轴恒定），吟唱 1 tick；批级取目标 1 环内最近的最多 3 名敌方 → 按 effects[] 定义序跨槽 slotOrder 结算：13 点折价伤害 → 写 6 tick 的 1 环格域 → 沿六邻域推 1 格；断链则后续成员不落账；耗能量 5、间隔 9 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f08_notary",
    "displayName": "正午公证处",
    "dmg": 10,
    "cd": 8,
    "cost": 4,
    "castTime": 2,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "oath",
        "ticks": 8
      }
    ],
    "defaultPolicy": "phase_is",
    "describe": "兑现档（相位为正午 day），吟唱 2 tick 誓约窗、归零的 tick 边界结算；批级取粘滞目标 1 环内最多 2 名敌方 → 10 点折价伤害并挂 8 tick oath 誓约标记（违例边界落账）；耗能量 4、间隔 8 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f08_bourse",
    "displayName": "情报交易所",
    "dmg": 9,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "highest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": [
      {
        "type": "gauge_shift",
        "gauge": 6
      },
      {
        "type": "damage",
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "enemy_charging",
    "describe": "兑现档（读到敌方蓄力预告，即情报定档），批级取自身 3 格内血量最高的 1 名友方 → +6 量表；伤害成员覆盖为粘滞敌方单体 9 点（按预告定档、批级命中集不变）；耗能量 4、间隔 7 tick。",
    "presentation": {
      "fx": "bolt"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f08_audience",
    "displayName": "观众席",
    "dmg": 0,
    "cd": 6,
    "cost": 3,
    "castTime": 1,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 4
      }
    ],
    "defaultPolicy": "facing_is",
    "describe": "兑现档（施法者 → 粘滞目标共线，即定义目标格），吟唱 1 tick；批级取粘滞目标 1 环内 1 名敌方 → 写 4 tick 的 1 环格域（短寿有期定义）；耗能量 3、间隔 6 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f08_pasture",
    "displayName": "灵魂牧场",
    "dmg": 0,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": [
      {
        "type": "gauge_shift",
        "gauge": 6
      },
      {
        "type": "mark",
        "category": "shepherd",
        "ticks": 8
      }
    ],
    "defaultPolicy": "peril",
    "describe": "兑现档（自身受击血量比 < 50%，即受击追偿），批级取自身 3 格内血量最低的 1 名友方 → +6 量表并挂 8 tick shepherd 追偿标记（受击登记由 StatusDef.trigger=on_damaged 承担，边界落账）；耗能量 4、间隔 7 tick。",
    "presentation": {
      "fx": "flame"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f09_refinery",
    "displayName": "欲望污水厂",
    "dmg": 12,
    "cd": 8,
    "cost": 5,
    "castTime": 0,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "appetite",
        "ticks": 10
      }
    ],
    "defaultPolicy": "enemy_charging",
    "describe": "兑现档（读到敌方蓄力/出手预告，即敌方行为可计价），批级取粘滞敌方单体 → 造成 12 点伤害并挂 10 tick appetite 欲望仓位（带类别、供违例计价读）；仓位阈值达档由 effects[] 定义序阈值 damage 引爆；耗能量 5、间隔 8 tick。",
    "presentation": {
      "fx": "flame"
    },
    "prerequisite": null
  },
  {
    "id": "sk_f09_bank",
    "displayName": "苦难银行",
    "dmg": 10,
    "cd": 9,
    "cost": 5,
    "castTime": 1,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "mark",
        "category": "affliction",
        "ticks": 8
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "has_category",
    "describe": "兑现档（粘滞目标带类别仓位，即有账可反照），吟唱 1 tick；批级取粘滞目标 1 环内 1 名敌方 → 10 点折价伤害并挂 8 tick affliction 苦难标记；标记按 stackPolicy 单调推栈（maxStacks 3、不可逆谱系），受击反照由 StatusDef.trigger=on_damaged 登记（边界落账）；量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 5、间隔 9 tick。",
    "presentation": {
      "fx": "spikes"
    },
    "prerequisite": null
  },
  {
    "id": "sk_l1_probe",
    "displayName": "斥候探针",
    "chainLevel": "L1",
    "dmg": 12,
    "cd": 10,
    "cost": 3,
    "castTime": 0,
    "prerequisite": null,
    "band": 1,
    "target": {
      "side": "enemy",
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "when": {
      "type": "all_of",
      "conditions": [
        {
          "type": "target_not_displaced",
          "window": 5
        },
        {
          "type": "missing_category",
          "category": "vulnerable"
        }
      ]
    },
    "effects": [
      {
        "type": "damage",
        "dmg": 12
      },
      {
        "type": "mark",
        "category": "vulnerable",
        "ticks": 8
      }
    ],
    "describe": "布设档 · 当目标站稳了 5 拍，且目标没有「易伤」时：对目标敌人造成 12 点伤害，并施加「易伤」标记 8 拍（受到的非反伤伤害提高 25%）（耗 3 能量，冷却 10 拍）。",
    "presentation": {
      "fx": "bolt"
    }
  },
  {
    "id": "sk_l2_t1_vanguard",
    "displayName": "先遣锋卫",
    "dmg": 12,
    "cd": 8,
    "cost": 4,
    "castTime": 0,
    "prerequisite": "t1",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "peril",
    "describe": "兑现档（自身 HP < 50% 或读到敌方蓄力），批级取粘滞目标 1 环内 1 名敌方 → 造成 12 点伤害；量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 4、间隔 8 tick。L2 天赋专属后继，仅当前 Setup 装配 t1 时进刷新池，买进空装配槽 1..3。",
    "presentation": {
      "fx": "spikes"
    }
  },
  {
    "id": "sk_l1_line",
    "displayName": "列阵穿刺",
    "dmg": 9,
    "cd": 6,
    "cost": 4,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 3
      },
      "pick": "nearest",
      "limit": 2
    },
    "shape": "line",
    "axis": "r",
    "length": 3,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "displace",
        "n": 1
      }
    ],
    "defaultPolicy": "facing_is",
    "describe": "兑现档（施法者 → 粘滞目标 cube 主轴恒定，即共线），批级取自身 3 格内 r 主轴线长 3 格上最近的至多 2 名敌方 → 按定义序 9 点折价伤害 → 沿六邻域推 1 格；耗能量 4、间隔 6 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "bolt"
    }
  },
  {
    "id": "sk_l1_reap",
    "displayName": "收割储能",
    "dmg": 8,
    "cd": 7,
    "cost": 3,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": 4,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 2
          },
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "on_kill",
    "describe": "兑现档（近 3 tick 内本方由该单位完成击杀），批级取粘滞目标 1 环内至多 2 名敌方 → 8 点折价伤害；量表成员覆盖为自身 2 格内血量最低的 1 名友方 +4 量表；耗能量 3、间隔 7 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "flame"
    }
  },
  {
    "id": "sk_l1_execute",
    "displayName": "残局处决",
    "dmg": 15,
    "cd": 8,
    "cost": 4,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      }
    ],
    "defaultPolicy": "hp_percent",
    "describe": "兑现档（粘滞目标血量比 < 50%），批级取粘滞敌方单体 → 造成 15 点伤害；耗能量 4、间隔 8 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "spikes"
    }
  },
  {
    "id": "sk_l1_charge",
    "displayName": "乘预告发",
    "dmg": 9,
    "cd": 6,
    "cost": 3,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": 4,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "enemy_charging",
    "describe": "兑现档（读到敌方蓄力预告，即可乘势出手），批级取粘滞敌方单体 → 造成 9 点伤害；量表成员覆盖为自身 +4 量表；耗能量 3、间隔 6 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "lightning"
    }
  },
  {
    "id": "sk_l1_phase",
    "displayName": "正午烙印",
    "dmg": 8,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "nearest",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 8
      }
    ],
    "defaultPolicy": "phase_is",
    "describe": "兑现档（相位为正午 day），批级取粘滞目标 1 环内最近的至多 2 名敌方 → 8 点折价伤害，并在该处写 8 tick 格域；耗能量 4、间隔 7 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "flame"
    }
  },
  {
    "id": "sk_l1_siege",
    "displayName": "合围压制",
    "dmg": 9,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "surrounded",
    "describe": "兑现档（目标六邻域内 ≥2 名己方存活，即合围），批级取目标 1 环内至多 2 名敌方 → 9 点伤害；量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 4、间隔 7 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "spikes"
    }
  },
  {
    "id": "sk_l1_surge",
    "displayName": "蓄势贯穿",
    "dmg": 9,
    "cd": 6,
    "cost": 3,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 3
      },
      "pick": "nearest",
      "limit": 2
    },
    "shape": "line",
    "axis": "r",
    "length": 3,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": 4,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "meter_compare",
    "describe": "兑现档（粘滞目标量表 ≥40），批级取目标 3 格内 r 主轴线长 3 格上最近的至多 2 名敌方 → 9 点伤害；量表成员覆盖为自身 +4 量表；耗能量 3、间隔 6 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "bolt"
    }
  },
  {
    "id": "sk_l1_nightfall",
    "displayName": "夜幕落印",
    "dmg": 8,
    "cd": 7,
    "cost": 3,
    "castTime": 0,
    "prerequisite": null,
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "hex_zone",
        "radius": 1,
        "ticks": 8
      }
    ],
    "defaultPolicy": "night_shadow",
    "describe": "兑现档（相位为夜且本方影辉 ≥3），批级取粘滞敌方单体 → 8 点伤害并在该处写 8 tick 格域；耗能量 3、间隔 7 tick。L1 通用基础，常驻刷新池。",
    "presentation": {
      "fx": "flame"
    }
  },
  {
    "id": "sk_l2_t1_breaker",
    "displayName": "锋卫破阵",
    "dmg": 11,
    "cd": 8,
    "cost": 4,
    "castTime": 0,
    "prerequisite": "t1",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "nearest",
      "limit": 3
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "displace",
        "n": 1
      }
    ],
    "defaultPolicy": "surrounded",
    "describe": "兑现档（粘滞目标六邻域内 ≥ 2 名己方存活，即合围），批级取目标 1 环内最近的最多 3 名敌方 → 按定义序 11 点折价伤害 → 沿六邻域推 1 格；耗能量 4、间隔 8 tick。L2 天赋专属后继，t1 的第二条后继（验天赋多出边），仅 t1 在位进池。",
    "presentation": {
      "fx": "spikes"
    }
  },
  {
    "id": "sk_l2_t2_bolt",
    "displayName": "星轨贯矢",
    "dmg": 10,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "prerequisite": "t2",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": -6,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "meter_compare",
    "describe": "兑现档（粘滞目标量表 ≥ 40），批级取粘滞敌方单体 → 造成 10 点伤害；量表成员覆盖为粘滞敌方单体 −6 量表（只收窄）；耗能量 4、间隔 7 tick。L2 天赋专属后继，仅 t2 在位进池。",
    "presentation": {
      "fx": "bolt"
    }
  },
  {
    "id": "sk_l2_t3_arc",
    "displayName": "雷弧连锁",
    "dmg": 12,
    "cd": 9,
    "cost": 5,
    "castTime": 0,
    "prerequisite": "t3",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 3
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      }
    ],
    "defaultPolicy": "enemy_charging",
    "describe": "兑现档（读到敌方蓄力预告），批级取目标 1 环内至多 3 名敌方 → 12 点按 3 命中折价、每格 4 点伤害；耗能量 5、间隔 9 tick。L2 天赋专属后继，仅 t3 在位进池。",
    "presentation": {
      "fx": "lightning"
    }
  },
  {
    "id": "sk_l2_t4_ward",
    "displayName": "磐石回响",
    "dmg": 9,
    "cd": 7,
    "cost": 4,
    "castTime": 0,
    "prerequisite": "t4",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "nearest",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "gauge_shift",
        "gauge": 5,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 3
          },
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "phase_is",
    "describe": "兑现档（相位为正午 day），批级取目标 1 环内最近的至多 2 名敌方 → 9 点折价伤害；量表成员覆盖为自身 3 格内血量最低的 1 名友方 +5 量表；耗能量 4、间隔 7 tick。L2 天赋专属后继，仅 t4 在位进池。",
    "presentation": {
      "fx": "bolt"
    }
  },
  {
    "id": "sk_l3_t1_finale",
    "displayName": "锋卫终式",
    "dmg": 18,
    "cd": 10,
    "cost": 6,
    "castTime": 0,
    "prerequisite": "sk_l2_t1_vanguard",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "nearest",
      "limit": 3
    },
    "shape": "ring",
    "radius": 1,
    "effects": [
      {
        "type": "damage"
      },
      {
        "type": "displace",
        "n": 1
      },
      {
        "type": "gauge_shift",
        "gauge": -8,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 0
          },
          "pick": "stable",
          "limit": 1
        },
        "shape": "single"
      }
    ],
    "defaultPolicy": "night_shadow",
    "describe": "兑现档（夜相位且本方影辉 ≥ 3），批级取目标 1 环内最近的最多 3 名敌方 → 按定义序 18 点折价伤害 → 沿六邻域推 1 格；量表成员覆盖为粘滞敌方单体 −8 量表（只收窄）；耗能量 6、间隔 10 tick。L3 通用后继，仅先遣锋卫在位进池，买进其所在装配槽并覆盖之。",
    "presentation": {
      "fx": "lightning"
    }
  }
] as const;
export const LEGACY_STATUSES = [
  {
    "id": "st_ledger_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "lowest_hp_percent",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_ledger_zone",
    "category": "zone",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "independent",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_vigil_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": []
  },
  {
    "id": "st_quarry_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "lowest_hp_percent",
      "limit": 3
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_pincer_zone",
    "category": "zone",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "independent",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_lease_mark",
    "category": "mark",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": []
  },
  {
    "id": "st_debt_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_expire",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": []
  },
  {
    "id": "st_ban_mark",
    "category": "mark",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": []
  },
  {
    "id": "st_hack_mark",
    "category": "mark",
    "duration": 6,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_expire",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": []
  },
  {
    "id": "st_appraise_mark",
    "category": "mark",
    "duration": 6,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "lowest_hp_percent",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_factory_zone",
    "category": "zone",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "independent",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_dawn_mark",
    "category": "mark",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_expire",
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": []
  },
  {
    "id": "st_root_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 3,
    "stackPolicy": "independent",
    "trigger": "on_tick",
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": []
  },
  {
    "id": "st_growth_zone",
    "category": "zone",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "independent",
    "trigger": "on_opportunity",
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_pipeline_zone",
    "category": "zone",
    "duration": 6,
    "maxStacks": 1,
    "stackPolicy": "independent",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "nearest",
      "limit": 3
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_oath_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 2
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_audience_zone",
    "category": "zone",
    "duration": 4,
    "maxStacks": 1,
    "stackPolicy": "independent",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  },
  {
    "id": "st_shepherd_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_damaged",
    "target": {
      "side": "ally",
      "area": {
        "center": "self",
        "n": 3
      },
      "pick": "lowest_hp_percent",
      "limit": 1
    },
    "shape": "ring",
    "radius": 3,
    "effects": []
  },
  {
    "id": "st_appetite_mark",
    "category": "mark",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 0
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "single",
    "effects": []
  },
  {
    "id": "st_affliction_mark",
    "category": "mark",
    "duration": 8,
    "maxStacks": 3,
    "stackPolicy": "independent",
    "trigger": "on_damaged",
    "target": {
      "side": "enemy",
      "area": {
        "center": "target",
        "n": 1
      },
      "pick": "stable",
      "limit": 1
    },
    "shape": "ring",
    "radius": 1,
    "effects": []
  }
] as const;
export const COUNTER_TALENT = {
  "id": "tc1_nightwatch",
  "displayName": "夜巡锋卫",
  "dmg": 22,
  "cd": 5,
  "cost": 3,
  "castTime": 0,
  "target": {
    "side": "enemy",
    "area": {
      "center": "target",
      "n": 0
    },
    "pick": "stable",
    "limit": 1
  },
  "shape": "single",
  "effects": [
    {
      "type": "damage"
    }
  ],
  "defaultPolicy": "night_shadow",
  "describe": "夜相兑现档（夜相位且我方影辉 ≥3 才出手）；批级取粘滞敌方单体 → 22 点折价伤害；耗能量 3、间隔 5 tick。天赋槽 0 随英雄发放、不可替换；与基准天赋 t1 数值逐项相同，差异只在缺省策略指向 night_shadow 分支组。",
  "prerequisite": null,
  "presentation": {
    "fx": "slash"
  }
} as const;
export const COUNTER_WARD_TALENT = {
  "id": "tc2_breach",
  "displayName": "破壁斥候",
  "dmg": 22,
  "cd": 5,
  "cost": 3,
  "castTime": 0,
  "target": {
    "side": "enemy",
    "area": {
      "center": "target",
      "n": 0
    },
    "pick": "stable",
    "limit": 1
  },
  "shape": "single",
  "effects": [
    {
      "type": "damage"
    },
    {
      "type": "mark",
      "category": "breach",
      "ticks": 10
    }
  ],
  "defaultPolicy": "always",
  "describe": "常驻兑现档（always）；批级取粘滞敌方单体 → 22 点折价伤害并挂 10 tick breach 破壁标记；耗能量 3、间隔 5 tick。天赋槽 0 随英雄发放、不可替换；dmg/cd/cost/castTime 与基准天赋 t1 逐项相同，差异只在 effects[] 多一个 breach 标记成员——读它的不是本技能，是敌方护壁在 tick 边界的可见集。",
  "prerequisite": null,
  "presentation": {
    "fx": "bolt"
  }
} as const;
