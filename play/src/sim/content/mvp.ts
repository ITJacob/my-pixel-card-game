export const MVP_HERO_DATA = {
  "h04A": {
    "id": "h04A",
    "faction": "派系·贰",
    "name": "灾祸影刃·切影",
    "line": 0,
    "hp": 215,
    "atk": 15,
    "rate": 18,
    "range": 1,
    "talent": {
      "id": "t04A",
      "name": "影步切入",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 14,
      "cost": 2,
      "castTime": 0,
      "ignoreRange": true,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "farthest",
        "limit": 1
      },
      "when": {
        "type": "has_far_enemy",
        "min": 2
      },
      "effects": [
        {
          "type": "leap"
        },
        {
          "type": "damage",
          "dmg": 16
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_04A",
        "name": "匿影脱身",
        "chainLevel": "L2",
        "prerequisite": "t04A",
        "band": 2,
        "cd": 12,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_category_below",
          "category": "untargetable",
          "maxStacks": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 16
          },
          {
            "type": "mark",
            "category": "untargetable",
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 20,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_04A",
        "name": "卸刃断势",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_04A",
        "band": 3,
        "cd": 11,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "missing_category",
          "category": "disarm"
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 24
          },
          {
            "type": "mark",
            "category": "disarm",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -2
          }
        ]
      },
      {
        "id": "sk_l4_04A",
        "name": "孤影绝杀",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_04A",
        "band": 0,
        "cd": 14,
        "cost": 4,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "self_has_category",
              "category": "untargetable",
              "minStacks": 1
            },
            {
              "type": "has_category",
              "category": "disarm",
              "minStacks": 1
            }
          ]
        },
        "clearSelfCategory": "untargetable",
        "effects": [
          {
            "type": "damage",
            "dmg": 36,
            "bonusIfIsolated": 16,
            "bonusIfCategory": "disarm",
            "bonusDmg": 10
          }
        ]
      }
    ]
  },
  "h04B": {
    "id": "h04B",
    "faction": "派系·贰",
    "name": "灾祸影刃·魅心",
    "line": 0,
    "hp": 235,
    "atk": 12,
    "rate": 16,
    "range": 2,
    "talent": {
      "id": "t04B",
      "name": "迷心低语",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 9,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "missing_category",
        "category": "charm"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 12
        },
        {
          "type": "mark",
          "category": "charm",
          "ticks": 4
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_04B",
        "name": "镜影脱身",
        "chainLevel": "L2",
        "prerequisite": "t04B",
        "band": 2,
        "cd": 10,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "charm"
            },
            {
              "type": "self_hp_below",
              "pct": 75
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 16
          },
          {
            "type": "mark",
            "category": "untargetable",
            "ticks": 4,
            "onSelf": true
          },
          {
            "type": "shield",
            "amount": 20,
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 15,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_04B",
        "name": "煽风点火",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_04B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "charm"
            },
            {
              "type": "enemies_clustered",
              "min": 2
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 22,
            "bonusIfCategory": "charm",
            "bonusDmg": 10
          },
          {
            "type": "mark",
            "category": "charm",
            "ticks": 4
          },
          {
            "type": "mark",
            "category": "vulnerable",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 18
          }
        ]
      },
      {
        "id": "sk_l4_04B",
        "name": "欢愉狂宴",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_04B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "charm"
            },
            {
              "type": "enemies_clustered",
              "min": 2
            },
            {
              "type": "self_hp_below",
              "pct": 60
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 72,
            "bonusIfCategory": "charm",
            "bonusDmg": 12
          },
          {
            "type": "mark",
            "category": "charm",
            "ticks": 4
          },
          {
            "type": "mark",
            "category": "brittle",
            "ticks": 6
          }
        ]
      }
    ]
  },
  "h05A": {
    "id": "h05A",
    "faction": "派系·贰",
    "name": "围猎狙手·四响",
    "line": 1,
    "hp": 195,
    "atk": 14,
    "rate": 16,
    "range": 4,
    "talent": {
      "id": "t05A",
      "name": "测距校准",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "cadence_below",
        "max": 3
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "mark",
          "category": "vulnerable",
          "ticks": 6
        },
        {
          "type": "cadence_shift",
          "amount": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_05A",
        "name": "后撤卡距",
        "chainLevel": "L2",
        "prerequisite": "t05A",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "nearest",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "distance_band",
              "min": 1,
              "max": 2
            },
            {
              "type": "missing_category",
              "category": "snare"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 18
          },
          {
            "type": "displace",
            "n": 1,
            "dir": "push"
          },
          {
            "type": "gauge_shift",
            "gauge": 18,
            "energy": 1,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_05A",
        "name": "第四响·穿甲",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_05A",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "resetCadence": true,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "cadence_at",
              "min": 3
            },
            {
              "type": "has_category",
              "category": "snare"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 34,
            "pierceShield": true,
            "bonusIfCategory": "vulnerable",
            "bonusDmg": 12
          },
          {
            "type": "mark",
            "category": "wound",
            "ticks": 6
          }
        ]
      },
      {
        "id": "sk_l4_05A",
        "name": "终幕点杀",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_05A",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "resetCadence": true,
        "onKillReset": {
          "resetCd": true,
          "refundEnergy": 3,
          "refundGauge": 35,
          "setCadence": 2
        },
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "hp_percent",
              "pct": 45
            },
            {
              "type": "cadence_at",
              "min": 3
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 46,
            "pierceShield": true,
            "bonusIfIsolated": 12
          }
        ]
      }
    ]
  },
  "h05B": {
    "id": "h05B",
    "faction": "派系·贰",
    "name": "围猎指挥部·收网",
    "line": 1,
    "hp": 205,
    "atk": 11,
    "rate": 16,
    "range": 3,
    "talent": {
      "id": "t05B",
      "name": "圈定猎场",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 7,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "not_in_zone"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 12
        },
        {
          "type": "hex_zone",
          "radius": 1,
          "ticks": 15,
          "zoneKind": "hunt"
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_05B",
        "name": "合围绞索",
        "chainLevel": "L2",
        "prerequisite": "t05B",
        "band": 2,
        "cd": 8,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "all_of",
          "conditions": [
            {
              "type": "in_zone"
            },
            {
              "type": "missing_category",
              "category": "snare"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 18
          },
          {
            "type": "displace",
            "n": 1,
            "dir": "pull"
          },
          {
            "type": "mark",
            "category": "snare",
            "ticks": 10
          }
        ]
      },
      {
        "id": "sk_l3_05B",
        "name": "猎场贯刺",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_05B",
        "band": 3,
        "cd": 12,
        "cost": 3,
        "shape": "line",
        "length": 7,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 7
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "snare"
            },
            {
              "type": "facing_is"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 72
          },
          {
            "type": "gauge_shift",
            "gauge": -12
          }
        ]
      },
      {
        "id": "sk_l4_05B",
        "name": "终幕围杀",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_05B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 2,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "snare"
            },
            {
              "type": "enemies_in_range",
              "min": 2
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 84,
            "bonusIfCategory": "snare",
            "bonusDmg": 24
          },
          {
            "type": "mark",
            "category": "snare",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 1,
            "onSelf": true
          }
        ]
      }
    ]
  },
  "h14A": {
    "id": "h14A",
    "faction": "派系·柒",
    "name": "月圆药房·预服",
    "line": 1,
    "hp": 145,
    "atk": 12,
    "rate": 15,
    "range": 4,
    "talent": {
      "id": "t14A",
      "name": "预服药剂",
      "band": 1,
      "cd": 7,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "ally",
        "pick": "lowest_hp_percent",
        "limit": 1
      },
      "when": {
        "type": "ally_missing_category",
        "category": "dawn"
      },
      "effects": [
        {
          "type": "mount_status",
          "statusId": "st_dawn"
        },
        {
          "type": "gauge_shift",
          "gauge": 8,
          "energy": 1
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_14A",
        "name": "护药温汤",
        "chainLevel": "L2",
        "prerequisite": "t14A",
        "band": 2,
        "cd": 12,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "ally",
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "ally_hp_below",
          "pct": 55
        },
        "effects": [
          {
            "type": "heal",
            "amount": 18
          },
          {
            "type": "shield",
            "amount": 24,
            "ticks": 8
          }
        ]
      },
      {
        "id": "sk_l3_14A",
        "name": "月华药矢",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_14A",
        "band": 3,
        "cd": 8,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "has_ally_category",
          "category": "dawn"
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 28
          },
          {
            "type": "mark",
            "category": "weaken",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 10,
            "energy": 1,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l4_14A",
        "name": "满月反哺",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_14A",
        "band": 0,
        "cd": 12,
        "cost": 4,
        "shape": "single",
        "target": {
          "side": "ally",
          "pick": "lowest_hp_percent",
          "limit": 3
        },
        "branches": [
          {
            "id": "full_moon",
            "when": {
              "type": "phase_is",
              "phase": "night"
            },
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "target": {
              "side": "ally",
              "pick": "lowest_hp_percent",
              "limit": 3
            },
            "shape": "single",
            "effects": [
              {
                "type": "shield",
                "amount": 24,
                "ticks": 8
              },
              {
                "type": "gauge_shift",
                "gauge": 24,
                "energy": 1
              }
            ]
          },
          {
            "id": "day_brew",
            "when": {
              "type": "all_of",
              "conditions": [
                {
                  "type": "phase_is",
                  "phase": "day"
                },
                {
                  "type": "has_ally_category",
                  "category": "dawn"
                }
              ]
            },
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            },
            "shape": "single",
            "effects": [
              {
                "type": "damage",
                "dmg": 26
              },
              {
                "type": "gauge_shift",
                "gauge": 20,
                "energy": 1,
                "onLowestAlly": true
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "shield",
            "amount": 24,
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "gauge": 24,
            "energy": 1
          }
        ]
      }
    ]
  },
  "h14B": {
    "id": "h14B",
    "faction": "派系·柒",
    "name": "月圆药房·续命",
    "line": 1,
    "hp": 185,
    "atk": 11,
    "rate": 16,
    "range": 3,
    "talent": {
      "id": "t14B",
      "name": "放血熬药",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "ally_missing_category",
        "category": "undying"
      },
      "effects": [
        {
          "type": "self_damage",
          "amount": 14
        },
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "shield",
          "amount": 16,
          "ticks": 6,
          "onLowestAlly": true
        },
        {
          "type": "gauge_shift",
          "gauge": 10,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_14B",
        "name": "净血回春",
        "chainLevel": "L2",
        "prerequisite": "t14B",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "ally",
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "ally_hp_below",
              "pct": 80
            },
            {
              "type": "ally_has_debuff"
            }
          ]
        },
        "effects": [
          {
            "type": "cleanse",
            "count": 1,
            "healPerCleanse": 10
          },
          {
            "type": "heal",
            "amount": 22
          },
          {
            "type": "mark",
            "category": "guard",
            "ticks": 5
          }
        ]
      },
      {
        "id": "sk_l3_14B",
        "name": "血月借命",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_14B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_ally_category",
              "category": "undying"
            },
            {
              "type": "ally_hp_below",
              "pct": 75
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 22,
            "perMissingHpPct": 25
          },
          {
            "type": "heal",
            "amount": 18,
            "onLowestAlly": true
          },
          {
            "type": "mark",
            "category": "empower",
            "ticks": 6,
            "onLowestAlly": true
          }
        ]
      },
      {
        "id": "sk_l4_14B",
        "name": "薄葬续命",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_14B",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "ally",
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "ally_hp_below",
              "pct": 55
            },
            {
              "type": "enemy_charging"
            }
          ]
        },
        "effects": [
          {
            "type": "cleanse",
            "count": 1
          },
          {
            "type": "mark",
            "category": "undying",
            "ticks": 7
          },
          {
            "type": "gauge_shift",
            "gauge": 25,
            "energy": 2
          }
        ]
      }
    ]
  },
  "h15A": {
    "id": "h15A",
    "faction": "派系·柒",
    "name": "大地农会·留根",
    "line": 0,
    "hp": 340,
    "atk": 9,
    "rate": 13,
    "range": 1,
    "talent": {
      "id": "t15A",
      "name": "盘根固土",
      "band": 1,
      "cd": 6,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "self",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "self_category_below",
        "category": "root",
        "maxStacks": 1
      },
      "effects": [
        {
          "type": "mount_status",
          "statusId": "st_root"
        },
        {
          "type": "shield",
          "amount": 18,
          "ticks": 10
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_15A",
        "name": "根墙引火",
        "chainLevel": "L2",
        "prerequisite": "t15A",
        "band": 2,
        "cd": 12,
        "cost": 2,
        "shape": "ring",
        "radius": 2,
        "target": {
          "side": "enemy",
          "area": {
            "center": "self",
            "n": 2
          },
          "pick": "nearest",
          "limit": 3
        },
        "when": {
          "type": "self_has_category",
          "category": "root",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 30
          },
          {
            "type": "mark",
            "category": "taunt",
            "ticks": 8
          },
          {
            "type": "shield",
            "amount": 22,
            "ticks": 10,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_15A",
        "name": "沃土生根",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_15A",
        "band": 3,
        "cd": 12,
        "cost": 3,
        "castTime": 0,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "self",
            "n": 1
          },
          "pick": "nearest",
          "limit": 3
        },
        "when": {
          "type": "not",
          "condition": {
            "type": "has_zone",
            "zoneKind": "sanctuary",
            "zoneSide": "ally"
          }
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 39,
            "bonusIfCategory": "taunt",
            "bonusDmg": 10
          },
          {
            "type": "hex_zone",
            "zoneKind": "sanctuary",
            "radius": 1,
            "ticks": 12,
            "interval": 4,
            "tickHeal": 10,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l4_15A",
        "name": "磐石盾撞",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_15A",
        "band": 0,
        "cd": 20,
        "cost": 4,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_has_shield",
          "min": 20
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 20,
            "perSelfShieldPct": 100
          },
          {
            "type": "mark",
            "category": "stun",
            "ticks": 4
          }
        ]
      }
    ]
  },
  "h21A": {
    "id": "h21A",
    "faction": "派系·玖",
    "name": "欲望污水厂·养仓",
    "line": 1,
    "hp": 255,
    "atk": 10,
    "rate": 15,
    "range": 3,
    "talent": {
      "id": "t21A",
      "name": "注入仓债",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 5,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "category_below",
        "category": "sewage",
        "maxStacks": 1
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 10
        },
        {
          "type": "mount_status",
          "statusId": "st_sewage"
        },
        {
          "type": "mark",
          "category": "wound",
          "ticks": 8
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_21A",
        "name": "腐水漫溢",
        "chainLevel": "L2",
        "prerequisite": "t21A",
        "band": 2,
        "cd": 11,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "has_category",
          "category": "sewage",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 12
          },
          {
            "type": "mount_status",
            "statusId": "st_sewage"
          },
          {
            "type": "mark",
            "category": "wound",
            "ticks": 8
          },
          {
            "type": "spread_status",
            "categories": [
              "sewage",
              "wound"
            ],
            "radius": 1,
            "limit": 2,
            "ticks": 8
          }
        ]
      },
      {
        "id": "sk_l3_21A",
        "name": "贪欲发酵",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_21A",
        "band": 3,
        "cd": 9,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "all_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "sewage",
              "minStacks": 1
            },
            {
              "type": "enemy_cast_recent",
              "window": 6
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 18
          },
          {
            "type": "amplify_stacks",
            "category": "sewage",
            "multiplier": 2
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -1
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 1,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l4_21A",
        "name": "仓爆清算",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_21A",
        "band": 0,
        "cd": 14,
        "cost": 4,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "has_category",
          "category": "sewage",
          "minStacks": 3
        },
        "effects": [
          {
            "type": "detonate_category",
            "category": "sewage",
            "baseDmg": 12,
            "perStackDmg": 14
          }
        ]
      }
    ]
  },
  "h22A": {
    "id": "h22A",
    "faction": "派系·玖",
    "name": "链枷狼首·借形",
    "line": 0,
    "hp": 280,
    "atk": 11,
    "rate": 15,
    "range": 3,
    "talent": {
      "id": "t22A",
      "name": "解枷化狼",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 10,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "all_of",
        "conditions": [
          {
            "type": "self_category_below",
            "category": "morph",
            "maxStacks": 1
          },
          {
            "type": "self_category_below",
            "category": "morph_rest",
            "maxStacks": 1
          }
        ]
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "mount_status",
          "statusId": "st_morph",
          "onSelf": true
        },
        {
          "type": "gauge_shift",
          "gauge": 12,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_22A",
        "name": "血爪与链枷",
        "chainLevel": "L2",
        "prerequisite": "t22A",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "branches": [
          {
            "id": "beast_claw",
            "when": {
              "type": "self_has_category",
              "category": "morph",
              "minStacks": 1
            },
            "band": 2,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "shape": "ring",
            "radius": 1,
            "target": {
              "side": "enemy",
              "area": {
                "center": "self",
                "n": 1
              },
              "pick": "stable",
              "limit": 3
            },
            "effects": [
              {
                "type": "damage",
                "dmg": 54
              },
              {
                "type": "heal",
                "amount": 20,
                "onSelf": true
              }
            ]
          },
          {
            "id": "human_flail",
            "when": {
              "type": "self_category_below",
              "category": "morph",
              "maxStacks": 1
            },
            "band": 2,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "shape": "single",
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            },
            "effects": [
              {
                "type": "damage",
                "dmg": 20
              },
              {
                "type": "mark",
                "category": "wound",
                "ticks": 6
              },
              {
                "type": "displace",
                "n": 1,
                "dir": "pull"
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 20
          },
          {
            "type": "mark",
            "category": "wound",
            "ticks": 6
          },
          {
            "type": "displace",
            "n": 1,
            "dir": "pull"
          }
        ]
      },
      {
        "id": "sk_l3_22A",
        "name": "撕喉与缚锁",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_22A",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "branches": [
          {
            "id": "beast_bite",
            "when": {
              "type": "self_has_category",
              "category": "morph",
              "minStacks": 1
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "shape": "single",
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            },
            "effects": [
              {
                "type": "damage",
                "dmg": 32,
                "bonusIfCategory": "wound",
                "bonusDmg": 12
              },
              {
                "type": "mark",
                "category": "brittle",
                "ticks": 6
              }
            ]
          },
          {
            "id": "human_bind",
            "when": {
              "type": "self_category_below",
              "category": "morph",
              "maxStacks": 1
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "shape": "single",
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            },
            "effects": [
              {
                "type": "damage",
                "dmg": 22
              },
              {
                "type": "mark",
                "category": "snare",
                "ticks": 6
              },
              {
                "type": "shield",
                "amount": 22,
                "ticks": 6,
                "onSelf": true
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 22
          },
          {
            "type": "mark",
            "category": "snare",
            "ticks": 6
          },
          {
            "type": "shield",
            "amount": 22,
            "ticks": 6,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l4_22A",
        "name": "满月狂嚎",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_22A",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "shape": "cone",
        "length": 2,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "self_has_category",
          "category": "morph",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 84
          },
          {
            "type": "mark",
            "category": "stun",
            "ticks": 4
          },
          {
            "type": "heal",
            "amount": 22,
            "onSelf": true
          }
        ]
      }
    ]
  },
  "h22B": {
    "id": "h22B",
    "faction": "派系·玖",
    "name": "苦难银行·反照",
    "line": 0,
    "hp": 325,
    "atk": 10,
    "rate": 14,
    "range": 1,
    "talent": {
      "id": "t22B",
      "name": "挂牌承苦",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 6,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "self",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "self_category_below",
        "category": "affliction",
        "maxStacks": 1
      },
      "effects": [
        {
          "type": "mount_status",
          "statusId": "st_affliction"
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_22B",
        "name": "代偿援护",
        "chainLevel": "L2",
        "prerequisite": "t22B",
        "band": 2,
        "cd": 12,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "ally_damaged_recent",
          "window": 4
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 14
          },
          {
            "type": "mount_status",
            "statusId": "st_affliction",
            "onSelf": true
          },
          {
            "type": "mark",
            "category": "cover",
            "ticks": 12,
            "onLowestOtherAlly": true
          }
        ]
      },
      {
        "id": "sk_l3_22B",
        "name": "放血记账",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_22B",
        "band": 3,
        "cd": 11,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_has_category",
          "category": "affliction",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "self_damage",
            "amount": 24
          },
          {
            "type": "mount_status",
            "statusId": "st_affliction",
            "onSelf": true
          },
          {
            "type": "damage",
            "dmg": 34
          },
          {
            "type": "gauge_shift",
            "gauge": -15
          }
        ]
      },
      {
        "id": "sk_l4_22B",
        "name": "本息反照",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_22B",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_hp_below",
          "pct": 50
        },
        "effects": [
          {
            "type": "mark",
            "category": "undying",
            "ticks": 6,
            "onSelf": true
          },
        {
          "type": "damage",
          "dmg": 16,
          "perMissingHpPct": 25
        }
      ]
    }
  ]
  },
  "h13A": {
    "id": "h13A",
    "faction": "派系·陆",
    "name": "星轨庄家·命轮",
    "line": 1,
    "hp": 200,
    "atk": 12,
    "rate": 15,
    "range": 4,
    "talent": {
      "id": "t13A",
      "name": "拨动命轮",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 7,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "effects": [],
      "branches": [
        {
          "id": "omen_lucky",
          "label": "吉签",
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 0,
          "when": {
            "type": "cadence_below",
            "max": 1
          },
          "effects": [
            {
              "type": "damage",
              "dmg": 10
            },
            {
              "type": "shield",
              "amount": 20,
              "ticks": 8,
              "onLowestAlly": true
            },
            {
              "type": "mark",
              "category": "haste",
              "ticks": 6,
              "onLowestAlly": true
            },
            {
              "type": "gauge_shift",
              "gauge": 14,
              "onLowestAlly": true
            }
          ]
        },
        {
          "id": "omen_ill",
          "label": "厄签",
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 1,
          "when": {
            "type": "all_of",
            "conditions": [
              {
                "type": "cadence_at",
                "min": 1
              },
              {
                "type": "cadence_below",
                "max": 2
              }
            ]
          },
          "effects": [
            {
              "type": "damage",
              "dmg": 18,
              "pierceShield": true
            },
            {
              "type": "mark",
              "category": "vulnerable",
              "ticks": 6
            },
            {
              "type": "mark",
              "category": "slow",
              "ticks": 6
            },
            {
              "type": "gauge_shift",
              "gauge": -18
            }
          ]
        },
        {
          "id": "omen_fate",
          "label": "启签",
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 2,
          "when": {
            "type": "cadence_at",
            "min": 2
          },
          "resetCadence": true,
          "effects": [
            {
              "type": "damage",
              "dmg": 24,
              "pierceShield": true
            },
            {
              "type": "gauge_shift",
              "gauge": 0,
              "energy": 2,
              "onSelf": true
            }
          ]
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_13A",
        "name": "积攒好运",
        "chainLevel": "L2",
        "prerequisite": "t13A",
        "band": 4,
        "cd": 10,
        "cost": 0,
        "castTime": 0,
        "passive": {
          "stats": {
            "startEnergy": 1,
            "startGauge": 15
          },
          "trigger": "on_damaged"
        },
        "effects": [
          {
            "type": "shield",
            "amount": 16,
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 14,
            "onSelf": true
          },
          {
            "type": "cadence_shift",
            "amount": 1,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_13A",
        "name": "盛极必衰",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_13A",
        "band": 2,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "target_has_shield",
              "min": 1
            },
            {
              "type": "target_has_buff"
            },
            {
              "type": "meter_compare",
              "tier": "normal"
            }
          ]
        },
        "effects": [
          {
            "type": "strip",
            "count": 1,
            "stripShield": true,
            "baseDmg": 24,
            "perStripDmg": 12
          },
          {
            "type": "mark",
            "category": "weaken",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": -20
          }
        ]
      },
      {
        "id": "sk_l4_13A",
        "name": "命运重启",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_13A",
        "band": 0,
        "cd": 20,
        "cost": 4,
        "castTime": 1,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "effects": [],
        "branches": [
          {
            "id": "fate_reboot",
            "label": "绝境重启",
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "when": {
              "type": "self_hp_below",
              "pct": 50
            },
            "target": {
              "side": "self",
              "limit": 1
            },
            "resetCadence": true,
            "effects": [
              {
                "type": "cleanse",
                "count": 3
              },
              {
                "type": "heal",
                "amount": 34,
                "onSelf": true
              },
              {
                "type": "shield",
                "amount": 28,
                "ticks": 8,
                "onSelf": true
              },
              {
                "type": "gauge_shift",
                "gauge": 30,
                "onSelf": true
              },
              {
                "type": "gauge_shift",
                "gauge": 0,
                "cd": -4,
                "onSelf": true,
                "skipSelfSlot": true
              }
            ]
          },
          {
            "id": "fate_verdict",
            "label": "宿命清算",
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "when": {
              "type": "cadence_at",
              "min": 2
            },
            "resetCadence": true,
            "effects": [
              {
                "type": "damage",
                "dmg": 40,
                "pierceShield": true,
                "bonusIfCategory": "vulnerable",
                "bonusDmg": 14
              },
              {
                "type": "gauge_shift",
                "gauge": -25,
                "energy": -2
              },
              {
                "type": "mark",
                "category": "stun",
                "ticks": 4
              }
            ]
          }
        ]
      }
    ]
  },
  "h13B": {
    "id": "h13B",
    "faction": "派系·陆",
    "name": "星轨庄家·借运",
    "line": 0,
    "hp": 275,
    "atk": 12,
    "rate": 15,
    "range": 2,
    "talent": {
      "id": "t13B",
      "name": "借运顺手",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "any_of",
        "conditions": [
          {
            "type": "meter_compare",
            "tier": "common"
          },
          {
            "type": "cadence_below",
            "max": 2
          }
        ]
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "steal_gauge",
          "pct": 40,
          "minAmount": 10,
          "maxAmount": 24
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_13B",
        "name": "吉凶护持",
        "chainLevel": "L2",
        "prerequisite": "t13B",
        "band": 2,
        "cd": 10,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "ally_hp_below",
              "pct": 85
            },
            {
              "type": "self_hp_below",
              "pct": 80
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 14
          },
          {
            "type": "mark",
            "category": "cover",
            "ticks": 7,
            "onLowestOtherAlly": true
          },
          {
            "type": "shield",
            "amount": 24,
            "ticks": 6,
            "onSelf": true,
            "onBreak": {
              "dmg": 16,
              "radius": 1,
              "limit": 3,
              "gauge": -12
            }
          }
        ]
      },
      {
        "id": "sk_l3_13B",
        "name": "转厄承运",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_13B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "meter_compare",
              "tier": "normal"
            },
            {
              "type": "hp_percent",
              "tier": "common"
            },
            {
              "type": "cadence_at",
              "min": 2
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 26
          },
          {
            "type": "transfer_debuff",
            "count": 2,
            "fallbackCategory": "brittle",
            "fallbackTicks": 6
          },
          {
            "type": "mark",
            "category": "immune",
            "ticks": 6,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l4_13B",
        "name": "命运天平",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_13B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "resetCadence": true,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "enemy_charging"
            },
            {
              "type": "self_hp_below",
              "pct": 60
            },
            {
              "type": "hp_percent",
              "tier": "normal"
            },
            {
              "type": "cadence_at",
              "min": 3
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 30,
            "pierceShield": true,
            "perMissingHpPct": 30
          },
          {
            "type": "steal_buff",
            "count": 1,
            "stealShield": true
          },
          {
            "type": "heal",
            "amount": 22,
            "onSelf": true
          }
        ]
      }
    ]
  },
  "h08A": {
    "id": "h08A",
    "faction": "派系·肆",
    "name": "诡影戏班·秘偶",
    "line": 1,
    "hp": 225,
    "atk": 10,
    "rate": 15,
    "range": 3,
    "talent": {
      "id": "t08A",
      "name": "秘偶提线",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "self_summon_below",
        "max": 2
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 10
        },
        {
          "type": "summon",
          "summonId": "sm_automaton",
          "maxActive": 2,
          "duration": 26
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_08A",
        "name": "灵线共鸣",
        "chainLevel": "L2",
        "prerequisite": "t08A",
        "band": 2,
        "cd": 10,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_summon_at",
          "min": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 12
          },
          {
            "type": "mark",
            "category": "haste",
            "ticks": 8,
            "onOwnSummons": true
          },
          {
            "type": "shield",
            "amount": 22,
            "ticks": 8,
            "onOwnSummons": true
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 1,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_08A",
        "name": "傀儡齐演",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_08A",
        "band": 3,
        "cd": 9,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_summon_at",
          "min": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 16,
            "perSelfSummonDmg": 8
          },
          {
            "type": "mark",
            "category": "brittle",
            "ticks": 8
          }
        ]
      },
      {
        "id": "sk_l4_08A",
        "name": "替身爆幕",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_08A",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 2,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "self_summon_at",
          "min": 2
        },
        "effects": [
          {
            "type": "detonate_summon",
            "dmg": 36,
            "radius": 1,
            "limit": 3,
            "markCategory": "wound",
            "markTicks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 2,
            "onSelf": true
          }
        ]
      }
    ]
  },
  "h18A": {
    "id": "h18A",
    "faction": "派系·捌",
    "name": "情报交易所·超载",
    "line": 1,
    "hp": 235,
    "atk": 11,
    "rate": 15,
    "range": 3,
    "talent": {
      "id": "t18A",
      "name": "充能中继",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 0,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "self_energy_below",
        "max": 8
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 12
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 3,
          "onSelf": true
        },
        {
          "type": "gauge_shift",
          "gauge": 12,
          "energy": 2,
          "onLowestOtherAlly": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_18A",
        "name": "冻流滞拍",
        "chainLevel": "L2",
        "prerequisite": "t18A",
        "band": 2,
        "cd": 11,
        "cost": 2,
        "castTime": 0,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "pick": "nearest",
          "limit": 2
        },
        "when": {
          "type": "missing_category",
          "category": "slow"
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 30
          },
          {
            "type": "mark",
            "category": "slow",
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 3,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_18A",
        "name": "逆流抽薪",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_18A",
        "band": 3,
        "cd": 10,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "slow",
              "minStacks": 1
            },
            {
              "type": "meter_compare",
              "tier": "common"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 24,
            "bonusIfCategory": "slow",
            "bonusDmg": 10
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -3
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 3,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 1,
            "onLowestOtherAlly": true
          }
        ]
      },
      {
        "id": "sk_l4_18A",
        "name": "全能超载",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_18A",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 0,
        "shape": "cone",
        "length": 2,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "self_energy_at",
          "min": 8
        },
        "spendAllEnergy": true,
        "effects": [
          {
            "type": "damage",
            "dmg": 30,
            "perSpentEnergyDmg": 3
          }
        ]
      }
    ]
  },
  "h07A": {
    "id": "h07A",
    "faction": "派系·叁",
    "name": "秩序黑客·篡律",
    "line": 0,
    "hp": 270,
    "atk": 12,
    "rate": 15,
    "range": 2,
    "talent": {
      "id": "t07A",
      "name": "律纹探针",
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "missing_category",
        "category": "weaken"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 18
        },
        {
          "type": "mark",
          "category": "weaken",
          "ticks": 8
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_07A",
        "name": "越权清洗",
        "chainLevel": "L2",
        "prerequisite": "t07A",
        "band": 2,
        "cd": 10,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 99
          },
          "pick": "debuffed_first",
          "limit": 1
        },
        "when": {
          "type": "ally_has_debuff"
        },
        "effects": [
          {
            "type": "cleanse",
            "count": 2,
            "healPerCleanse": 16
          },
          {
            "type": "shield",
            "amount": 24,
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "gauge": 15
          }
        ]
      },
      {
        "id": "sk_l3_07A",
        "name": "逆向拆解",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_07A",
        "band": 3,
        "cd": 11,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "target_has_buff"
        },
        "effects": [
          {
            "type": "strip",
            "count": 2,
            "stripShield": true,
            "baseDmg": 28,
            "bonusIfCategory": "weaken",
            "bonusDmg": 8,
            "perStripDmg": 12,
            "selfShieldPerStrip": 18,
            "shieldTicks": 8
          }
        ]
      },
      {
        "id": "sk_l4_07A",
        "name": "法条覆写",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_07A",
        "band": 0,
        "cd": 15,
        "cost": 4,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "enemy_charging"
            },
            {
              "type": "enemy_buff_count",
              "min": 2
            }
          ]
        },
        "effects": [
          {
            "type": "strip",
            "count": 1,
            "stripShield": true,
            "baseDmg": 78,
            "perStripDmg": 10
          },
          {
            "type": "mark",
            "category": "silence",
            "ticks": 5
          }
        ]
      }
    ]
  },
  "h07B": {
    "id": "h07B",
    "faction": "派系·叁",
    "name": "秩序黑客·连坐",
    "line": 0,
    "hp": 265,
    "atk": 12,
    "rate": 16,
    "range": 2,
    "talent": {
      "id": "t07B",
      "name": "植入连坐",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "chain",
      "radius": 2,
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 2
      },
      "when": {
        "type": "missing_category",
        "category": "fatal_link"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 24
        },
        {
          "type": "mark",
          "category": "fatal_link",
          "ticks": 10
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_07B",
        "name": "链路扩编",
        "chainLevel": "L2",
        "prerequisite": "t07B",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "fatal_link"
            },
            {
              "type": "self_hp_below",
              "pct": 75
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 16
          },
          {
            "type": "spread_status",
            "categories": [
              "fatal_link"
            ],
            "radius": 2,
            "limit": 2,
            "ticks": 10
          },
          {
            "type": "shield",
            "amount": 22,
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 12,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_07B",
        "name": "单点重罚",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_07B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "fatal_link"
            },
            {
              "type": "enemy_has_category",
              "category": "fatal_link"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 28,
            "bonusIfCategory": "fatal_link",
            "bonusDmg": 14
          },
          {
            "type": "mark",
            "category": "vulnerable",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": -12
          }
        ]
      },
      {
        "id": "sk_l4_07B",
        "name": "全网连诛",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_07B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "fatal_link"
            },
            {
              "type": "enemies_clustered",
              "min": 2
            },
            {
              "type": "enemy_charging"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 78,
            "bonusIfCategory": "fatal_link",
            "bonusDmg": 12
          },
          {
            "type": "mark",
            "category": "fatal_link",
            "ticks": 10
          },
          {
            "type": "mark",
            "category": "weaken",
            "ticks": 6
          }
        ]
      }
    ]
  },
  "h11A": {
    "id": "h11A",
    "faction": "派系·伍",
    "name": "知识掮客·窥秘",
    "line": 1,
    "hp": 215,
    "atk": 11,
    "rate": 15,
    "range": 3,
    "talent": {
      "id": "t11A",
      "name": "星象布阵",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "not_in_zone",
        "zoneKind": "beacon",
        "zoneSide": "ally"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "hex_zone",
          "zoneKind": "beacon",
          "radius": 1,
          "ticks": 14
        },
        {
          "type": "mark",
          "category": "brittle",
          "ticks": 6
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_11A",
        "name": "隐秘注视",
        "chainLevel": "L2",
        "prerequisite": "t11A",
        "band": 4,
        "cd": 8,
        "cost": 0,
        "castTime": 0,
        "passive": {
          "stats": {
            "startEnergy": 1
          },
          "trigger": "on_skill_cast"
        },
        "effects": [
          {
            "type": "gauge_shift",
            "onSelf": true,
            "gauge": 14,
            "energy": 1
          },
          {
            "type": "gauge_shift",
            "onSelf": true,
            "gauge": 0,
            "cd": -1,
            "skipSelfSlot": true
          }
        ]
      },
      {
        "id": "sk_l3_11A",
        "name": "知识税单",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_11A",
        "band": 2,
        "cd": 9,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "in_zone",
              "zoneKind": "beacon",
              "zoneSide": "ally"
            },
            {
              "type": "target_has_buff"
            },
            {
              "type": "enemy_cast_recent",
              "window": 6
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 26,
            "pierceShield": true,
            "bonusIfCategory": "brittle",
            "bonusDmg": 10
          },
          {
            "type": "mark",
            "category": "weaken",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -2
          }
        ]
      },
      {
        "id": "sk_l4_11A",
        "name": "星穹终解",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_11A",
        "band": 0,
        "cd": 15,
        "cost": 4,
        "castTime": 2,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "in_zone",
              "zoneKind": "beacon",
              "zoneSide": "ally"
            },
            {
              "type": "has_category",
              "category": "brittle"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 96,
            "pierceShield": true,
            "bonusIfCategory": "brittle",
            "bonusDmg": 14
          },
          {
            "type": "mark",
            "category": "silence",
            "ticks": 5
          },
          {
            "type": "gauge_shift",
            "gauge": -15
          }
        ]
      }
    ]
  },
  "h11B": {
    "id": "h11B",
    "faction": "派系·伍",
    "name": "知识掮客·放逐",
    "line": 1,
    "hp": 205,
    "atk": 11,
    "rate": 16,
    "range": 3,
    "talent": {
      "id": "t11B",
      "name": "秘境税契",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "missing_category",
        "category": "freeze_gauge"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "gauge_shift",
          "gauge": -10,
          "energy": -1
        },
        {
          "type": "gauge_shift",
          "gauge": 12,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_11B",
        "name": "开局放逐",
        "chainLevel": "L2",
        "prerequisite": "t11B",
        "band": 4,
        "cd": 0,
        "cost": 0,
        "castTime": 0,
        "passive": {
          "stats": {
            "startEnergy": 1
          },
          "trigger": "on_battle_start"
        },
        "effects": [
          {
            "type": "mark",
            "category": "exile",
            "ticks": 10,
            "onSymmetricEnemy": true
          }
        ]
      },
      {
        "id": "sk_l3_11B",
        "name": "落单清算",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_11B",
        "band": 3,
        "cd": 9,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "in_zone",
              "zoneKind": "beacon",
              "zoneSide": "ally"
            },
            {
              "type": "enemy_has_category",
              "category": "exile"
            },
            {
              "type": "self_energy_at",
              "min": 5
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 28,
            "bonusIfIsolated": 16
          },
          {
            "type": "mark",
            "category": "freeze_gauge",
            "ticks": 3
          },
          {
            "type": "gauge_shift",
            "gauge": -10
          }
        ]
      },
      {
        "id": "sk_l4_11B",
        "name": "禁域放逐",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_11B",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "castTime": 1,
        "ignoreRange": true,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "farthest",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "enemy_charging"
            },
            {
              "type": "has_far_enemy",
              "min": 2
            },
            {
              "type": "self_hp_below",
              "pct": 65
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 32,
            "pierceShield": true
          },
          {
            "type": "mark",
            "category": "exile",
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "gauge": 18,
            "cd": -2,
            "skipSelfSlot": true,
            "onSelf": true
          }
        ]
      }
    ]
  },
  "h03A": {
    "id": "h03A",
    "faction": "派系·壹",
    "name": "长夜值守·更钟",
    "line": 0,
    "hp": 295,
    "atk": 12,
    "rate": 15,
    "range": 1,
    "talent": {
      "id": "t03A",
      "name": "晨昏叩钟",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "branches": [
        {
          "id": "day_watch",
          "when": {
            "type": "phase_is",
            "phase": "day"
          },
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 0,
          "effects": [
            {
              "type": "damage",
              "dmg": 16
            },
            {
              "type": "mark",
              "category": "immune",
              "ticks": 8,
              "onSelf": true
            }
          ]
        },
        {
          "id": "night_toll",
          "when": {
            "type": "phase_is",
            "phase": "night"
          },
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 1,
          "effects": [
            {
              "type": "damage",
              "dmg": 24
            },
            {
              "type": "mark",
              "category": "freeze_gauge",
              "ticks": 4
            }
          ]
        }
      ],
      "effects": [
        {
          "type": "damage",
          "dmg": 16
        },
        {
          "type": "mark",
          "category": "immune",
          "ticks": 8,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_03A",
        "name": "定更护幕",
        "chainLevel": "L2",
        "prerequisite": "t03A",
        "band": 2,
        "cd": 14,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "ally",
          "pick": "lowest_hp_percent",
          "limit": 2
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "ally_missing_category",
              "category": "immune"
            },
            {
              "type": "ally_missing_category",
              "category": "empower"
            }
          ]
        },
        "effects": [
          {
            "type": "mark",
            "category": "immune",
            "ticks": 8
          },
          {
            "type": "mark",
            "category": "empower",
            "ticks": 10
          }
        ]
      },
      {
        "id": "sk_l3_03A",
        "name": "停摆敲击",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_03A",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "branches": [
          {
            "id": "day_stall",
            "when": {
              "type": "all_of",
              "conditions": [
                {
                  "type": "phase_is",
                  "phase": "day"
                },
                {
                  "type": "any_of",
                  "conditions": [
                    {
                      "type": "self_has_category",
                      "category": "immune"
                    },
                    {
                      "type": "self_has_category",
                      "category": "empower"
                    }
                  ]
                }
              ]
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "effects": [
              {
                "type": "damage",
                "dmg": 24
              },
              {
                "type": "shield",
                "onSelf": true,
                "amount": 20,
                "ticks": 6
              },
              {
                "type": "gauge_shift",
                "gauge": -15
              }
            ]
          },
          {
            "id": "night_stall",
            "when": {
              "type": "phase_is",
              "phase": "night"
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "effects": [
              {
                "type": "damage",
                "dmg": 32
              },
              {
                "type": "gauge_shift",
                "gauge": -20,
                "energy": -2
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 24
          },
          {
            "type": "shield",
            "onSelf": true,
            "amount": 20,
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": -15
          }
        ]
      },
      {
        "id": "sk_l4_03A",
        "name": "子夜终钟",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_03A",
        "band": 0,
        "cd": 21,
        "cost": 5,
        "castTime": 4,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 3
        },
        "branches": [
          {
            "id": "day_bell",
            "when": {
              "type": "all_of",
              "conditions": [
                {
                  "type": "phase_is",
                  "phase": "day"
                },
                {
                  "type": "self_has_category",
                  "category": "immune"
                }
              ]
            },
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "effects": [
              {
                "type": "damage",
                "dmg": 105
              },
              {
                "type": "mark",
                "category": "freeze_gauge",
                "ticks": 5
              }
            ]
          },
          {
            "id": "night_bell",
            "when": {
              "type": "phase_is",
              "phase": "night"
            },
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "effects": [
              {
                "type": "damage",
                "dmg": 138
              },
              {
                "type": "mark",
                "category": "freeze_gauge",
                "ticks": 6
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 105
          },
          {
            "type": "mark",
            "category": "freeze_gauge",
            "ticks": 5
          }
        ]
      }
    ]
  },
  "h03B": {
    "id": "h03B",
    "faction": "派系·壹",
    "name": "长夜值守·催钟",
    "line": 1,
    "hp": 205,
    "atk": 11,
    "rate": 16,
    "range": 3,
    "talent": {
      "id": "t03B",
      "name": "拨针催更",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "branches": [
        {
          "id": "hell_chime",
          "when": {
            "type": "phase_is",
            "phase": "hell"
          },
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 0,
          "effects": [
            {
              "type": "damage",
              "dmg": 22,
              "pierceShield": true
            },
            {
              "type": "gauge_shift",
              "gauge": 15,
              "energy": 1,
              "onSelf": true
            }
          ]
        },
        {
          "id": "wind_clock",
          "when": {
            "type": "always"
          },
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 1,
          "effects": [
            {
              "type": "damage",
              "dmg": 14
            },
            {
              "type": "advance_clock",
              "amount": 50
            },
            {
              "type": "gauge_shift",
              "gauge": 0,
              "energy": 1,
              "onSelf": true
            }
          ]
        }
      ],
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "advance_clock",
          "amount": 50
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_03B",
        "name": "入夜借钟",
        "chainLevel": "L2",
        "prerequisite": "t03B",
        "band": 2,
        "cd": 10,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "branches": [
          {
            "id": "hell_aegis",
            "when": {
              "type": "phase_is",
              "phase": "hell"
            },
            "band": 2,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "effects": [
              {
                "type": "damage",
                "dmg": 20
              },
              {
                "type": "shield",
                "amount": 26,
                "ticks": 6,
                "onSelf": true
              },
              {
                "type": "mark",
                "category": "haste",
                "ticks": 6,
                "onSelf": true
              }
            ]
          },
          {
            "id": "rush_night",
            "when": {
              "type": "always"
            },
            "band": 2,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "effects": [
              {
                "type": "damage",
                "dmg": 16
              },
              {
                "type": "advance_clock",
                "amount": 75
              },
              {
                "type": "shield",
                "amount": 20,
                "ticks": 6,
                "onSelf": true
              },
              {
                "type": "gauge_shift",
                "gauge": 15,
                "onSelf": true
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 16
          },
          {
            "type": "advance_clock",
            "amount": 75
          },
          {
            "type": "shield",
            "amount": 20,
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 15,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_03B",
        "name": "炼狱共鸣",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_03B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "branches": [
          {
            "id": "hell_reap",
            "when": {
              "type": "phase_is",
              "phase": "hell"
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "effects": [
              {
                "type": "damage",
                "dmg": 36,
                "pierceShield": true
              },
              {
                "type": "mark",
                "category": "brittle",
                "ticks": 6
              },
              {
                "type": "gauge_shift",
                "gauge": -15
              }
            ]
          },
          {
            "id": "night_toll",
            "when": {
              "type": "any_of",
              "conditions": [
                {
                  "type": "phase_is",
                  "phase": "night"
                },
                {
                  "type": "self_energy_at",
                  "min": 5
                }
              ]
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "effects": [
              {
                "type": "damage",
                "dmg": 26
              },
              {
                "type": "advance_clock",
                "amount": 50
              },
              {
                "type": "gauge_shift",
                "gauge": -12,
                "energy": -1
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 26
          },
          {
            "type": "advance_clock",
            "amount": 50
          },
          {
            "type": "gauge_shift",
            "gauge": -12,
            "energy": -1
          }
        ]
      },
      {
        "id": "sk_l4_03B",
        "name": "末钟叩狱",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_03B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "branches": [
          {
            "id": "hell_judgment",
            "when": {
              "type": "phase_is",
              "phase": "hell"
            },
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "effects": [
              {
                "type": "damage",
                "dmg": 96,
                "pierceShield": true
              },
              {
                "type": "mark",
                "category": "freeze_gauge",
                "ticks": 4
              },
              {
                "type": "gauge_shift",
                "gauge": -18
              }
            ]
          },
          {
            "id": "summon_hell",
            "when": {
              "type": "any_of",
              "conditions": [
                {
                  "type": "phase_is",
                  "phase": "night"
                },
                {
                  "type": "enemy_charging"
                },
                {
                  "type": "self_hp_below",
                  "pct": 70
                }
              ]
            },
            "band": 0,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "effects": [
              {
                "type": "damage",
                "dmg": 72
              },
              {
                "type": "advance_clock",
                "amount": 150
              },
              {
                "type": "mark",
                "category": "freeze_gauge",
                "ticks": 3
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 72
          },
          {
            "type": "advance_clock",
            "amount": 150
          },
          {
            "type": "mark",
            "category": "freeze_gauge",
            "ticks": 3
          }
        ]
      }
    ]
  },
  "h10A": {
    "id": "h10A",
    "faction": "派系·肆",
    "name": "当铺大盗·窃命",
    "line": 0,
    "hp": 255,
    "atk": 12,
    "rate": 16,
    "range": 2,
    "talent": {
      "id": "t10A",
      "name": "顺手牵势",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 9,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "any_of",
        "conditions": [
          {
            "type": "target_has_buff"
          },
          {
            "type": "meter_compare",
            "tier": "common"
          }
        ]
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "steal_buff",
          "count": 1,
          "stealShield": true
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": -1
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_10A",
        "name": "惯窃本能",
        "chainLevel": "L2",
        "prerequisite": "t10A",
        "band": 4,
        "cd": 4,
        "cost": 0,
        "passive": {
          "stats": {
            "rateBonus": 1,
            "startEnergy": 1
          },
          "trigger": "on_basic_attack"
        },
        "effects": [
          {
            "type": "steal_atk",
            "amount": 3,
            "ticks": 14,
            "cap": 18,
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            }
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -1,
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            }
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 1,
            "onSelf": true
          },
          {
            "type": "steal_gauge",
            "amount": 10,
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            }
          }
        ]
      },
      {
        "id": "sk_l3_10A",
        "name": "厄运转嫁",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_10A",
        "band": 2,
        "cd": 11,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "ally_has_debuff"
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
            "dmg": 20
          },
          {
            "type": "transfer_debuff",
            "count": 2,
            "fallbackCategory": "vulnerable",
            "fallbackTicks": 6
          },
          {
            "type": "shield",
            "amount": 20,
            "ticks": 6,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l4_10A",
        "name": "窃时漏洞",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_10A",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "meter_compare",
              "tier": "normal"
            },
            {
              "type": "target_has_buff"
            },
            {
              "type": "self_hp_below",
              "pct": 60
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 36,
            "pierceShield": true
          },
          {
            "type": "steal_buff",
            "count": 2,
            "stealShield": true
          },
          {
            "type": "steal_atk",
            "amount": 5,
            "ticks": 14,
            "cap": 18
          },
          {
            "type": "steal_gauge",
            "pct": 60,
            "minAmount": 20,
            "maxAmount": 45
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "cd": 4
          },
          {
            "type": "mark",
            "category": "haste",
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 2,
            "onSelf": true
          }
        ]
      }
    ]
  },
  "h16A": {
    "id": "h16A",
    "faction": "派系·捌",
    "name": "雷暴枢纽·链弧",
    "line": 0,
    "hp": 260,
    "atk": 12,
    "rate": 16,
    "range": 2,
    "talent": {
      "id": "t16A",
      "name": "雷弧试探",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "chain",
      "radius": 2,
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 2
      },
      "when": {
        "type": "missing_category",
        "category": "slow"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 30
        },
        {
          "type": "mark",
          "category": "slow",
          "ticks": 6
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_16A",
        "name": "风暴共振",
        "chainLevel": "L2",
        "prerequisite": "t16A",
        "band": 2,
        "cd": 14,
        "cost": 2,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 1
          },
          "pick": "lowest_hp_percent",
          "limit": 3
        },
        "when": {
          "type": "adjacent_ally_count",
          "min": 1
        },
        "effects": [
          {
            "type": "mark",
            "category": "conduit",
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "cd": -3,
            "skipSelfSlot": true
          }
        ]
      },
      {
        "id": "sk_l3_16A",
        "name": "高压击穿",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_16A",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "shape": "chain",
        "radius": 2,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "target_has_shield",
              "min": 1
            },
            {
              "type": "has_category",
              "category": "slow"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 57,
            "bonusIfCategory": "slow",
            "bonusDmg": 8
          },
          {
            "type": "mark",
            "category": "brittle",
            "ticks": 6
          }
        ]
      },
      {
        "id": "sk_l4_16A",
        "name": "雷暴清算",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_16A",
        "band": 0,
        "cd": 15,
        "cost": 4,
        "castTime": 2,
        "shape": "chain",
        "radius": 2,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 4
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "enemies_clustered",
              "min": 2
            },
            {
              "type": "self_has_category",
              "category": "conduit"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 60,
            "perHopBonus": 7
          },
          {
            "type": "gauge_shift",
            "gauge": -12
          }
        ]
      }
    ]
  },
  "h12A": {
    "id": "h12A",
    "faction": "派系·伍",
    "name": "完美工厂·筑壁",
    "line": 0,
    "hp": 310,
    "atk": 11,
    "rate": 14,
    "range": 1,
    "talent": {
      "id": "t12A",
      "name": "立壁封线",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "not",
        "condition": {
          "type": "has_zone",
          "zoneKind": "wall",
          "zoneSide": "ally",
          "nearTarget": true
        }
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "hex_zone",
          "zoneKind": "wall",
          "placement": "behind_target",
          "ticks": 12
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_12A",
        "name": "固壁御阵",
        "chainLevel": "L2",
        "prerequisite": "t12A",
        "band": 2,
        "cd": 10,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "self",
          "limit": 1
        },
        "when": {
          "type": "has_zone",
          "zoneKind": "wall",
          "zoneSide": "ally"
        },
        "effects": [
          {
            "type": "mark",
            "category": "guard",
            "ticks": 8,
            "onSelf": true
          },
          {
            "type": "mark",
            "category": "guard",
            "ticks": 8,
            "onLowestOtherAlly": true
          },
          {
            "type": "gauge_shift",
            "gauge": 15,
            "energy": 1,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_12A",
        "name": "压壁重撞",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_12A",
        "band": 3,
        "cd": 9,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_zone",
              "zoneKind": "wall",
              "zoneSide": "any",
              "nearTarget": true
            },
            {
              "type": "target_displaced",
              "window": 5
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 22
          },
          {
            "type": "displace",
            "dir": "push",
            "n": 2,
            "wallSlam": {
              "dmg": 16,
              "stunTicks": 4
            }
          }
        ]
      },
      {
        "id": "sk_l4_12A",
        "name": "断壁贯杀",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_12A",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "castTime": 2,
        "shape": "line",
        "length": 7,
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 7
        },
        "when": {
          "type": "all_of",
          "conditions": [
            {
              "type": "has_zone",
              "zoneKind": "wall",
              "zoneSide": "ally"
            },
            {
              "type": "self_has_category",
              "category": "guard"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 98,
            "bonusIfCategory": "stun",
            "bonusDmg": 14
          },
          {
            "type": "displace",
            "dir": "push",
            "n": 1,
            "wallSlam": {
              "dmg": 12,
              "stunTicks": 3
            }
          }
        ]
      }
    ]
  },
  "h12B": {
    "id": "h12B",
    "faction": "派系·伍",
    "name": "完美工厂·磁塔",
    "line": 0,
    "hp": 295,
    "atk": 11,
    "rate": 15,
    "range": 2,
    "talent": {
      "id": "t12B",
      "name": "架设磁塔",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 10,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "any_of",
        "conditions": [
          {
            "type": "not",
            "condition": {
              "type": "has_zone",
              "zoneKind": "totem",
              "zoneSide": "ally"
            }
          },
          {
            "type": "self_hp_below",
            "pct": 75
          }
        ]
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 12
        },
        {
          "type": "hex_zone",
          "zoneKind": "totem",
          "placement": "near_target",
          "ticks": 16,
          "interval": 4,
          "pulseRadius": 2,
          "tickDmg": 12
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_12B",
        "name": "磁极偏折",
        "chainLevel": "L2",
        "prerequisite": "t12B",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_zone",
              "zoneKind": "totem",
              "zoneSide": "ally"
            },
            {
              "type": "self_hp_below",
              "pct": 80
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 16
          },
          {
            "type": "displace",
            "n": 1,
            "dir": "push",
            "wallSlam": {
              "dmg": 14,
              "stunTicks": 3
            }
          },
          {
            "type": "shield",
            "amount": 24,
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 12,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_12B",
        "name": "电磁过载",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_12B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_zone",
              "zoneKind": "totem",
              "zoneSide": "ally"
            },
            {
              "type": "enemies_clustered",
              "min": 2
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 26
          },
          {
            "type": "mark",
            "category": "conduit",
            "ticks": 8,
            "onSelf": true
          },
          {
            "type": "mark",
            "category": "disarm",
            "ticks": 4
          }
        ]
      },
      {
        "id": "sk_l4_12B",
        "name": "磁暴坍缩",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_12B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_zone",
              "zoneKind": "totem",
              "zoneSide": "ally",
              "nearTarget": true
            },
            {
              "type": "enemies_clustered",
              "min": 2
            },
            {
              "type": "enemy_charging"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 78
          },
          {
            "type": "displace",
            "n": 1,
            "dir": "pull"
          },
          {
            "type": "mark",
            "category": "stun",
            "ticks": 3
          },
          {
            "type": "gauge_shift",
            "gauge": -15
          }
        ]
      }
    ]
  },
  "h06A": {
    "id": "h06A",
    "faction": "派系·叁",
    "name": "秩序法庭·律令",
    "line": 0,
    "hp": 265,
    "atk": 12,
    "rate": 15,
    "range": 2,
    "talent": {
      "id": "t06A",
      "name": "禁法通告",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 12,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "missing_category",
        "category": "cast_tax"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 12
        },
        {
          "type": "mount_status",
          "statusId": "st_cast_tax"
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_06A",
        "name": "缴械令状",
        "chainLevel": "L2",
        "prerequisite": "t06A",
        "band": 2,
        "cd": 14,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "missing_category",
          "category": "disarm"
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 18
          },
          {
            "type": "mark",
            "category": "disarm",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": -12
          }
        ]
      },
      {
        "id": "sk_l3_06A",
        "name": "禁声法槌",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_06A",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "all_of",
          "conditions": [
            {
              "type": "missing_category",
              "category": "silence"
            },
            {
              "type": "any_of",
              "conditions": [
                {
                  "type": "has_category",
                  "category": "cast_tax"
                },
                {
                  "type": "has_category",
                  "category": "disarm"
                },
                {
                  "type": "enemy_charging"
                }
              ]
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 24
          },
          {
            "type": "mark",
            "category": "silence",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -2
          }
        ]
      },
      {
        "id": "sk_l4_06A",
        "name": "终审裁决",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_06A",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "castTime": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "cast_tax"
            },
            {
              "type": "has_category",
              "category": "silence"
            },
            {
              "type": "has_category",
              "category": "disarm"
            },
            {
              "type": "enemy_charging"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 46,
            "pierceShield": true,
            "bonusIfCategory": "cast_tax",
            "bonusDmg": 14
          },
          {
            "type": "mark",
            "category": "stun",
            "ticks": 4
          }
        ]
      }
    ]
  },
  "h06B": {
    "id": "h06B",
    "faction": "派系·叁",
    "name": "秩序法庭·查封",
    "line": 1,
    "hp": 215,
    "atk": 12,
    "rate": 16,
    "range": 3,
    "talent": {
      "id": "t06B",
      "name": "签发查封令",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "missing_category",
        "category": "seal_order"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 12
        },
        {
          "type": "mount_status",
          "statusId": "st_seal_order"
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_06B",
        "name": "冻结资产",
        "chainLevel": "L2",
        "prerequisite": "t06B",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "seal_order"
            },
            {
              "type": "target_has_shield",
              "min": 1
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 18
          },
          {
            "type": "mark",
            "category": "wound",
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "gauge": -14
          }
        ]
      },
      {
        "id": "sk_l3_06B",
        "name": "强拆清算",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_06B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "target_has_shield",
              "min": 1
            },
            {
              "type": "target_has_buff"
            },
            {
              "type": "has_category",
              "category": "seal_order"
            }
          ]
        },
        "effects": [
          {
            "type": "strip",
            "count": 2,
            "stripShield": true,
            "baseDmg": 22,
            "bonusIfCategory": "seal_order",
            "bonusDmg": 10,
            "perStripDmg": 10
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -1
          }
        ]
      },
      {
        "id": "sk_l4_06B",
        "name": "全额罚没",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_06B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "seal_order"
            },
            {
              "type": "target_has_shield",
              "min": 1
            },
            {
              "type": "enemies_clustered",
              "min": 2
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 84,
            "pierceShield": true,
            "bonusIfCategory": "seal_order",
            "bonusDmg": 14
          },
          {
            "type": "mount_status",
            "statusId": "st_seal_order"
          },
          {
            "type": "mark",
            "category": "wound",
            "ticks": 6
          }
        ]
      }
    ]
  },
  "h19A": {
    "id": "h19A",
    "name": "观众席·催眠",
    "faction": "派系·捌",
    "hp": 220,
    "atk": 11,
    "rate": 15,
    "range": 4,
    "line": 1,
    "talent": {
      "id": "t19A",
      "name": "心理催眠",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 11,
      "cost": 2,
      "castTime": 0,
      "ignoreRange": true,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "farthest",
        "limit": 1
      },
      "when": {
        "type": "not",
        "condition": {
          "type": "enemy_has_category",
          "category": "sleep"
        }
      },
      "effects": [
        {
          "type": "mark",
          "category": "sleep",
          "ticks": 8
        },
        {
          "type": "gauge_shift",
          "gauge": 0,
          "energy": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_19A",
        "name": "潜意识织网",
        "chainLevel": "L2",
        "prerequisite": "t19A",
        "band": 2,
        "cd": 10,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "self",
          "limit": 1
        },
        "when": {
          "type": "enemy_has_category",
          "category": "sleep"
        },
        "effects": [
          {
            "type": "mark",
            "category": "empower",
            "ticks": 8,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": 2,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "cd": -2,
            "onSelf": true,
            "skipSelfSlot": true
          }
        ]
      },
      {
        "id": "sk_l3_19A",
        "name": "失声暗示",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_19A",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "all_of",
          "conditions": [
            {
              "type": "missing_category",
              "category": "sleep"
            },
            {
              "type": "missing_category",
              "category": "silence"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 24
          },
          {
            "type": "mark",
            "category": "silence",
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "gauge": 0,
            "energy": -2
          }
        ]
      },
      {
        "id": "sk_l4_19A",
        "name": "梦魇惊醒",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_19A",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "castTime": 0,
        "ignoreRange": true,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "farthest",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "enemy_has_category",
              "category": "sleep"
            },
            {
              "type": "has_category",
              "category": "silence"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 32,
            "pierceShield": true,
            "bonusIfCategory": "sleep",
            "bonusDmg": 12
          },
          {
            "type": "mark",
            "category": "stun",
            "ticks": 4
          }
        ]
      }
    ]
  },
  "h01A": {
    "id": "h01A",
    "name": "黄昏中转站·摆渡",
    "faction": "派系·壹",
    "hp": 290,
    "atk": 11,
    "rate": 15,
    "range": 1,
    "line": 0,
    "talent": {
      "id": "t01A",
      "name": "渡灯脆盾",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "not",
        "condition": {
          "type": "self_has_shield",
          "min": 1
        }
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "shield",
          "onSelf": true,
          "amount": 18,
          "ticks": 8,
          "onBreak": {
            "dmg": 14,
            "radius": 1,
            "limit": 3,
            "gauge": -10
          }
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_01A",
        "name": "渡口护持",
        "chainLevel": "L2",
        "prerequisite": "t01A",
        "band": 2,
        "cd": 11,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 99
          },
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "ally_damaged_recent",
          "window": 4
        },
        "effects": [
          {
            "type": "shield",
            "amount": 24,
            "ticks": 8,
            "onBreak": {
              "dmg": 18,
              "radius": 1,
              "limit": 3,
              "gauge": -12
            }
          },
          {
            "type": "gauge_shift",
            "gauge": 15
          },
          {
            "type": "gauge_shift",
            "onSelf": true,
            "energy": 1
          }
        ]
      },
      {
        "id": "sk_l3_01A",
        "name": "催渡逼战",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_01A",
        "band": 3,
        "cd": 9,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_has_shield",
          "min": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 24
          },
          {
            "type": "mark",
            "category": "taunt",
            "ticks": 6
          },
          {
            "type": "mark",
            "category": "brittle",
            "ticks": 6
          }
        ]
      },
      {
        "id": "sk_l4_01A",
        "name": "黄昏渡劫",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_01A",
        "band": 0,
        "cd": 18,
        "cost": 4,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 99
          },
          "pick": "lowest_hp_percent",
          "limit": 2
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "ally_hp_below",
              "pct": 50
            },
            {
              "type": "enemy_charging"
            }
          ]
        },
        "effects": [
          {
            "type": "shield",
            "amount": 36,
            "ticks": 8,
            "onBreak": {
              "dmg": 22,
              "radius": 1,
              "limit": 3,
              "stunTicks": 3,
              "gauge": -12
            }
          },
          {
            "type": "gauge_shift",
            "gauge": 20
          }
        ]
      }
    ]
  },
  "h01B": {
    "id": "h01B",
    "faction": "派系·壹",
    "name": "黄昏剑誓·双契",
    "line": 1,
    "hp": 225,
    "atk": 13,
    "rate": 16,
    "range": 3,
    "talent": {
      "id": "t01B",
      "name": "守誓·入静",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 9,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "all_of",
        "conditions": [
          {
            "type": "self_category_below",
            "category": "stance_calm",
            "maxStacks": 1
          },
          {
            "type": "any_of",
            "conditions": [
              {
                "type": "self_category_below",
                "category": "stance_fury",
                "maxStacks": 1
              },
              {
                "type": "self_hp_below",
                "pct": 60
              }
            ]
          }
        ]
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "switch_stance",
          "stance": "calm",
          "onSelf": true
        },
        {
          "type": "shield",
          "amount": 22,
          "ticks": 6,
          "onSelf": true
        },
        {
          "type": "cleanse",
          "count": 1,
          "onSelf": true
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_01B",
        "name": "破誓·燃狂",
        "chainLevel": "L2",
        "prerequisite": "t01B",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "self_has_category",
          "category": "stance_calm",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 20
          },
          {
            "type": "mark",
            "category": "vulnerable",
            "ticks": 6
          },
          {
            "type": "switch_stance",
            "stance": "fury",
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_01B",
        "name": "黄昏双刃",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_01B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "branches": [
          {
            "id": "fury_line",
            "when": {
              "type": "self_has_category",
              "category": "stance_fury",
              "minStacks": 1
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 0,
            "shape": "line",
            "length": 7,
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 3
            },
            "effects": [
              {
                "type": "damage",
                "dmg": 66
              },
              {
                "type": "gauge_shift",
                "gauge": 12,
                "onSelf": true
              }
            ]
          },
          {
            "id": "calm_guard",
            "when": {
              "type": "self_has_category",
              "category": "stance_calm",
              "minStacks": 1
            },
            "band": 3,
            "sink": "skill",
            "sinkScope": "unit",
            "order": 1,
            "shape": "single",
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            },
            "effects": [
              {
                "type": "damage",
                "dmg": 22
              },
              {
                "type": "mark",
                "category": "weaken",
                "ticks": 6
              },
              {
                "type": "shield",
                "amount": 22,
                "ticks": 6,
                "onLowestAlly": true
              }
            ]
          }
        ],
        "effects": [
          {
            "type": "damage",
            "dmg": 22
          },
          {
            "type": "mark",
            "category": "weaken",
            "ticks": 6
          },
          {
            "type": "shield",
            "amount": 22,
            "ticks": 6,
            "onLowestAlly": true
          }
        ]
      },
      {
        "id": "sk_l4_01B",
        "name": "暮光终裁",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_01B",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 1,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "self_has_category",
          "category": "stance_fury",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 42,
            "pierceShield": true,
            "perMissingHpPct": 20
          },
          {
            "type": "switch_stance",
            "stance": "calm",
            "onSelf": true
          },
          {
            "type": "shield",
            "amount": 24,
            "ticks": 6,
            "onSelf": true
          }
        ]
      }
    ]
  },
  "h09A": {
    "id": "h09A",
    "name": "时空行商·期票",
    "faction": "派系·肆",
    "hp": 225,
    "atk": 11,
    "rate": 15,
    "range": 3,
    "line": 1,
    "talent": {
      "id": "t09A",
      "name": "签发期票",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "missing_category",
        "category": "debt_bank"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 12
        },
        {
          "type": "mark",
          "category": "debt_bank",
          "ticks": 14,
          "bankPct": 40,
          "bankMax": 160
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_09A",
        "name": "过桥借款",
        "chainLevel": "L2",
        "prerequisite": "t09A",
        "band": 2,
        "cd": 10,
        "cost": 1,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "self",
          "limit": 1
        },
        "when": {
          "type": "has_category",
          "category": "debt_bank",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "self_damage",
            "amount": 14
          },
          {
            "type": "gauge_shift",
            "onSelf": true,
            "gauge": 45,
            "energy": 3
          },
          {
            "type": "gauge_shift",
            "onSelf": true,
            "gauge": 0,
            "cd": -2,
            "skipSelfSlot": true
          }
        ]
      },
      {
        "id": "sk_l3_09A",
        "name": "重笔入账",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_09A",
        "band": 3,
        "cd": 8,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "has_category",
          "category": "debt_bank",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 30
          },
          {
            "type": "mark",
            "category": "slow",
            "ticks": 6
          }
        ]
      },
      {
        "id": "sk_l4_09A",
        "name": "到期贴现",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_09A",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "banked_at",
          "min": 20
        },
        "effects": [
          {
            "type": "settle_bank",
            "baseDmg": 30,
            "bankPct": 70
          },
          {
            "type": "gauge_shift",
            "gauge": -15
          }
        ]
      }
    ]
  },
  "h09B": {
    "id": "h09B",
    "faction": "派系·肆",
    "name": "时空行商·折跃",
    "line": 0,
    "hp": 255,
    "atk": 12,
    "rate": 16,
    "range": 2,
    "talent": {
      "id": "t09B",
      "name": "界标锚定",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "missing_category",
        "category": "waybill"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 14
        },
        {
          "type": "mark",
          "category": "waybill",
          "ticks": 10
        },
        {
          "type": "displace",
          "n": 1,
          "dir": "push",
          "wallSlam": {
            "dmg": 12,
            "stunTicks": 3
          }
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_09B",
        "name": "折跃换位",
        "chainLevel": "L2",
        "prerequisite": "t09B",
        "band": 2,
        "cd": 9,
        "cost": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "waybill"
            },
            {
              "type": "target_not_displaced",
              "window": 3
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 16
          },
          {
            "type": "displace",
            "dir": "swap"
          },
          {
            "type": "shield",
            "amount": 22,
            "ticks": 6,
            "onSelf": true
          },
          {
            "type": "gauge_shift",
            "gauge": 15,
            "onSelf": true
          }
        ]
      },
      {
        "id": "sk_l3_09B",
        "name": "锚点扩散",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_09B",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "waybill"
            },
            {
              "type": "target_displaced",
              "window": 3
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 22,
            "bonusIfCategory": "waybill",
            "bonusDmg": 8
          },
          {
            "type": "mark",
            "category": "waybill",
            "ticks": 10
          },
          {
            "type": "spread_status",
            "category": "waybill",
            "radius": 1,
            "limit": 2,
            "ticks": 10
          },
          {
            "type": "gauge_shift",
            "gauge": -12
          }
        ]
      },
      {
        "id": "sk_l4_09B",
        "name": "星门坍缩",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_09B",
        "band": 0,
        "cd": 15,
        "cost": 4,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "has_category",
              "category": "waybill"
            },
            {
              "type": "enemies_clustered",
              "min": 2
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 60
          },
          {
            "type": "detonate_category",
            "category": "waybill",
            "baseDmg": 14,
            "perStackDmg": 14
          },
          {
            "type": "displace",
            "n": 1,
            "dir": "pull"
          }
        ]
      }
    ]
  },
  "h17A": {
    "id": "h17A",
    "faction": "派系·捌",
    "name": "正午公证处·烈阳",
    "line": 1,
    "hp": 230,
    "atk": 10,
    "rate": 15,
    "range": 3,
    "talent": {
      "id": "t17A",
      "name": "炽阳开庭",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "not_in_zone",
        "zoneKind": "hazard",
        "zoneSide": "ally"
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 10
        },
        {
          "type": "hex_zone",
          "zoneKind": "hazard",
          "radius": 1,
          "ticks": 12,
          "interval": 4,
          "tickDmg": 10
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_17A",
        "name": "日耀圣歌",
        "chainLevel": "L2",
        "prerequisite": "t17A",
        "band": 2,
        "cd": 11,
        "cost": 2,
        "castTime": 0,
        "shape": "ring",
        "radius": 2,
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 2
          },
          "pick": "lowest_hp_percent",
          "limit": 2
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "in_zone",
              "zoneKind": "hazard",
              "zoneSide": "ally"
            },
            {
              "type": "enemy_cast_recent",
              "window": 6
            }
          ]
        },
        "effects": [
          {
            "type": "mount_status",
            "statusId": "st_assist_oath"
          },
          {
            "type": "shield",
            "amount": 16,
            "ticks": 6
          },
          {
            "type": "gauge_shift",
            "onSelf": true,
            "gauge": 0,
            "energy": 2
          }
        ]
      },
      {
        "id": "sk_l3_17A",
        "name": "烈日留影",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_17A",
        "band": 3,
        "cd": 9,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "in_zone",
          "zoneKind": "hazard",
          "zoneSide": "ally"
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 24
          },
          {
            "type": "mark",
            "category": "snare",
            "ticks": 6
          },
          {
            "type": "mark",
            "category": "wound",
            "ticks": 8
          }
        ]
      },
      {
        "id": "sk_l4_17A",
        "name": "正午焚决",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_17A",
        "band": 0,
        "cd": 18,
        "cost": 5,
        "castTime": 3,
        "shape": "ring",
        "radius": 1,
        "target": {
          "side": "enemy",
          "area": {
            "center": "target",
            "n": 1
          },
          "pick": "stable",
          "limit": 3
        },
        "when": {
          "type": "in_zone",
          "zoneKind": "hazard",
          "zoneSide": "ally"
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 102,
            "bonusIfCategory": "wound",
            "bonusDmg": 16
          },
          {
            "type": "hex_zone",
            "zoneKind": "hazard",
            "radius": 1,
            "ticks": 10,
            "interval": 4,
            "tickDmg": 10,
            "shape": "single",
            "target": {
              "side": "enemy",
              "area": {
                "center": "target",
                "n": 0
              },
              "pick": "stable",
              "limit": 1
            }
          }
        ]
      }
    ]
  },
  "h02A": {
    "id": "h02A",
    "faction": "派系·壹",
    "name": "死亡账房·遗嘱",
    "line": 1,
    "hp": 215,
    "atk": 11,
    "rate": 15,
    "range": 3,
    "talent": {
      "id": "t02A",
      "name": "立嘱记账",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "effects": [],
      "branches": [
        {
          "id": "after_loss",
          "label": "减员追责",
          "when": {
            "type": "dead_count"
          },
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 0,
          "effects": [
            {
              "type": "damage",
              "dmg": 22
            },
            {
              "type": "mount_status",
              "onLowestAlly": true,
              "statusId": "st_will_pact"
            },
            {
              "type": "shield",
              "onLowestAlly": true,
              "amount": 16,
              "ticks": 6
            }
          ]
        },
        {
          "id": "write_will",
          "label": "立嘱护持",
          "when": {
            "type": "ally_missing_category",
            "category": "will_pact"
          },
          "band": 1,
          "sink": "skill",
          "sinkScope": "unit",
          "order": 1,
          "effects": [
            {
              "type": "damage",
              "dmg": 14
            },
            {
              "type": "mount_status",
              "onLowestAlly": true,
              "statusId": "st_will_pact"
            },
            {
              "type": "shield",
              "onLowestAlly": true,
              "amount": 14,
              "ticks": 6
            }
          ]
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_02A",
        "name": "生前典押",
        "chainLevel": "L2",
        "prerequisite": "t02A",
        "band": 2,
        "cd": 11,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 99
          },
          "pick": "lowest_hp_percent",
          "limit": 1
        },
        "when": {
          "type": "has_ally_category",
          "category": "will_pact",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "shield",
            "amount": 24,
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "gauge": 18
          },
          {
            "type": "mark",
            "category": "empower",
            "ticks": 8
          },
          {
            "type": "gauge_shift",
            "onSelf": true,
            "gauge": 0,
            "energy": 1
          }
        ]
      },
      {
        "id": "sk_l3_02A",
        "name": "残息催命",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_02A",
        "band": 3,
        "cd": 9,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "hp_percent",
          "pct": 55
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 28,
            "pierceShield": true
          },
          {
            "type": "mount_status",
            "statusId": "st_death_bill"
          }
        ]
      },
      {
        "id": "sk_l4_02A",
        "name": "终末总账",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_02A",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 2,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "any_of",
          "conditions": [
            {
              "type": "any_death_recent",
              "window": 10
            },
            {
              "type": "outnumbered"
            }
          ]
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 54,
            "pierceShield": true
          },
          {
            "type": "mount_status",
            "statusId": "st_death_bill"
          },
          {
            "type": "shield",
            "onSelf": true,
            "amount": 22,
            "ticks": 6
          }
        ]
      }
    ]
  },
  "h20A": {
    "id": "h20A",
    "faction": "派系·捌",
    "name": "灵魂牧场·牧铃",
    "line": 0,
    "hp": 300,
    "atk": 12,
    "rate": 15,
    "range": 1,
    "talent": {
      "id": "t20A",
      "name": "系铃连魂",
      "chainLevel": "L0",
      "prerequisite": null,
      "band": 1,
      "cd": 8,
      "cost": 2,
      "castTime": 0,
      "shape": "single",
      "target": {
        "side": "ally",
        "area": {
          "center": "self",
          "n": 99
        },
        "pick": "lowest_hp_percent",
        "limit": 3
      },
      "when": {
        "type": "ally_missing_category",
        "category": "soul_link"
      },
      "effects": [
        {
          "type": "mark",
          "category": "soul_link",
          "ticks": 12
        },
        {
          "type": "shield",
          "amount": 14,
          "ticks": 6
        }
      ]
    },
    "chain": [
      {
        "id": "sk_l2_20A",
        "name": "牧铃续命",
        "chainLevel": "L2",
        "prerequisite": "t20A",
        "band": 2,
        "cd": 11,
        "cost": 2,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 99
          },
          "pick": "lowest_hp_percent",
          "limit": 3
        },
        "when": {
          "type": "has_ally_category",
          "category": "soul_link",
          "minStacks": 1
        },
        "effects": [
          {
            "type": "heal",
            "amount": 14
          },
          {
            "type": "mark",
            "category": "soul_link",
            "ticks": 10
          },
          {
            "type": "gauge_shift",
            "onSelf": true,
            "gauge": 0,
            "energy": 1
          }
        ]
      },
      {
        "id": "sk_l3_20A",
        "name": "牧犬护栏",
        "chainLevel": "L3",
        "prerequisite": "sk_l2_20A",
        "band": 3,
        "cd": 10,
        "cost": 3,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "enemy",
          "pick": "stable",
          "limit": 1
        },
        "when": {
          "type": "ally_damaged_recent",
          "window": 4
        },
        "effects": [
          {
            "type": "damage",
            "dmg": 22
          },
          {
            "type": "mark",
            "category": "taunt",
            "ticks": 5
          },
          {
            "type": "mount_status",
            "onSelf": true,
            "statusId": "st_guard_counter"
          }
        ]
      },
      {
        "id": "sk_l4_20A",
        "name": "群魂共鸣",
        "chainLevel": "L4",
        "prerequisite": "sk_l3_20A",
        "band": 0,
        "cd": 16,
        "cost": 4,
        "castTime": 0,
        "shape": "single",
        "target": {
          "side": "ally",
          "area": {
            "center": "self",
            "n": 99
          },
          "pick": "lowest_hp_percent",
          "limit": 4
        },
        "when": {
          "type": "ally_category_count",
          "category": "soul_link",
          "min": 2
        },
        "effects": [
          {
            "type": "shield",
            "amount": 24,
            "ticks": 8
          },
          {
            "type": "mark",
            "category": "soul_link",
            "ticks": 12
          },
          {
            "type": "damage",
            "target": {
              "side": "enemy",
              "pick": "stable",
              "limit": 1
            },
            "dmg": 18,
            "perAllyCategory": {
              "category": "soul_link",
              "bonus": 10
            }
          }
        ]
      }
    ]
  }
} as const;
export const SUMMON_DATA = {
  "sm_automaton": {
    "id": "sm_automaton",
    "name": "提线秘偶",
    "line": 0,
    "hp": 115,
    "atk": 11,
    "rate": 15,
    "range": 1,
    "duration": 26
  }
} as const;
export const MVP_STATUS_DATA = {
  "st_dawn": {
    "id": "st_dawn",
    "category": "dawn",
    "duration": 8,
    "maxStacks": 2,
    "stackPolicy": "independent",
    "trigger": "on_expire",
    "effects": [
      {
        "type": "gauge_shift",
        "gauge": 14
      },
      {
        "type": "heal",
        "amount": 8
      }
    ]
  },
  "st_root": {
    "id": "st_root",
    "category": "root",
    "duration": 12,
    "maxStacks": 3,
    "stackPolicy": "independent",
    "trigger": "on_tick",
    "interval": 4,
    "effects": [
      {
        "type": "heal",
        "amount": 2
      }
    ]
  },
  "st_sewage": {
    "id": "st_sewage",
    "category": "sewage",
    "duration": 16,
    "maxStacks": 5,
    "stackPolicy": "refresh",
    "trigger": "on_tick",
    "interval": 4,
    "effects": [
      {
        "type": "damage",
        "dmg": 4
      }
    ]
  },
  "st_affliction": {
    "id": "st_affliction",
    "category": "affliction",
    "duration": 12,
    "maxStacks": 3,
    "stackPolicy": "refresh",
    "trigger": "on_damaged",
    "effects": [
      {
        "type": "gauge_shift",
        "gauge": -7,
        "onAttacker": true
      },
      {
        "type": "reflect_dmg",
        "amount": 5,
        "onAttacker": true
      }
    ]
  },
  "st_breach": {
    "id": "st_breach",
    "category": "breach",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_opportunity",
    "effects": []
  },
  "st_morph": {
    "id": "st_morph",
    "category": "morph",
    "duration": 18,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_expire",
    "effects": [
      {
        "type": "mark",
        "category": "morph_rest",
        "ticks": 10
      },
      {
        "type": "gauge_shift",
        "gauge": 0,
        "energy": 2
      }
    ]
  },
  "st_will_pact": {
    "id": "st_will_pact",
    "category": "will_pact",
    "duration": 12,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_death",
    "effects": [
      {
        "type": "shield",
        "amount": 24,
        "ticks": 8
      },
      {
        "type": "gauge_shift",
        "gauge": 15,
        "energy": 2
      }
    ]
  },
  "st_cast_tax": {
    "id": "st_cast_tax",
    "category": "cast_tax",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_skill_cast",
    "effects": [
      {
        "type": "damage",
        "dmg": 20,
        "pierceShield": true
      },
      {
        "type": "gauge_shift",
        "gauge": -15
      }
    ]
  },
  "st_seal_order": {
    "id": "st_seal_order",
    "category": "seal_order",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_sustain",
    "effects": [
      {
        "type": "damage",
        "dmg": 18,
        "pierceShield": true
      },
      {
        "type": "gauge_shift",
        "gauge": 0,
        "energy": -1
      }
    ]
  },
  "st_death_bill": {
    "id": "st_death_bill",
    "category": "death_bill",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_death",
    "effects": [
      {
        "type": "damage",
        "dmg": 28,
        "radius": 1,
        "limit": 3
      },
      {
        "type": "shield",
        "amount": 16,
        "ticks": 6
      },
      {
        "type": "gauge_shift",
        "gauge": 0,
        "energy": 2
      }
    ]
  },
  "st_assist_oath": {
    "id": "st_assist_oath",
    "category": "assist_oath",
    "duration": 10,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_ally_attack",
    "effects": [
      {
        "type": "damage",
        "dmg": 14
      }
    ]
  },
  "st_guard_counter": {
    "id": "st_guard_counter",
    "category": "guard_counter",
    "duration": 8,
    "maxStacks": 1,
    "stackPolicy": "refresh",
    "trigger": "on_ally_damaged",
    "effects": [
      {
        "type": "damage",
        "dmg": 15,
        "onAttacker": true
      },
      {
        "type": "gauge_shift",
        "gauge": -10,
        "onAttacker": true
      }
    ]
  }
} as const;
export const COUNTER_BREACH_DATA = {
  "id": "h_breach",
  "faction": "对策样例",
  "name": "破壁斥候",
  "line": 0,
  "hp": 280,
  "atk": 13,
  "rate": 15,
  "range": 1,
  "talent": {
    "id": "t_breach",
    "name": "破壁撞击",
    "band": 1,
    "cd": 7,
    "cost": 3,
    "shape": "single",
    "target": {
      "side": "enemy",
      "pick": "stable",
      "limit": 1
    },
    "when": {
      "type": "missing_category",
      "category": "breach"
    },
    "effects": [
      {
        "type": "damage",
        "dmg": 18
      },
      {
        "type": "displace",
        "n": 1,
        "dir": "push"
      },
      {
        "type": "mount_status",
        "statusId": "st_breach"
      }
    ]
  },
  "chain": [
    {
      "id": "sk_l2_04A",
      "name": "折返换位",
      "band": 1,
      "cd": 6,
      "cost": 3,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "target_displaced",
        "window": 12
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 16
        },
        {
          "type": "displace",
          "n": 1,
          "dir": "swap"
        }
      ]
    },
    {
      "id": "sk_l4_04A",
      "name": "界线崩塌",
      "band": 3,
      "cd": 8,
      "cost": 4,
      "shape": "ring",
      "target": {
        "side": "enemy",
        "pick": "nearest",
        "limit": 3
      },
      "when": {
        "type": "distance_band",
        "min": 1,
        "max": 2
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 30
        },
        {
          "type": "displace",
          "n": 1,
          "dir": "push"
        }
      ]
    }
  ]
} as const;
export const NO_BREACH_CTRL_DATA = {
  "id": "h_nobreach_ctrl",
  "faction": "对策样例",
  "name": "无破壁对照",
  "line": 0,
  "hp": 280,
  "atk": 13,
  "rate": 15,
  "range": 1,
  "talent": {
    "id": "t_nobreach_ctrl",
    "name": "破壁撞击",
    "band": 1,
    "cd": 7,
    "cost": 3,
    "shape": "single",
    "target": {
      "side": "enemy",
      "pick": "stable",
      "limit": 1
    },
    "when": {
      "type": "target_not_displaced",
      "window": 12
    },
    "effects": [
      {
        "type": "damage",
        "dmg": 18
      },
      {
        "type": "displace",
        "n": 1,
        "dir": "push"
      }
    ]
  },
  "chain": [
    {
      "id": "sk_l2_04A",
      "name": "折返换位",
      "band": 1,
      "cd": 6,
      "cost": 3,
      "shape": "single",
      "target": {
        "side": "enemy",
        "pick": "stable",
        "limit": 1
      },
      "when": {
        "type": "target_displaced",
        "window": 12
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 16
        },
        {
          "type": "displace",
          "n": 1,
          "dir": "swap"
        }
      ]
    },
    {
      "id": "sk_l4_04A",
      "name": "界线崩塌",
      "band": 3,
      "cd": 8,
      "cost": 4,
      "shape": "ring",
      "target": {
        "side": "enemy",
        "pick": "nearest",
        "limit": 3
      },
      "when": {
        "type": "distance_band",
        "min": 1,
        "max": 2
      },
      "effects": [
        {
          "type": "damage",
          "dmg": 30
        },
        {
          "type": "displace",
          "n": 1,
          "dir": "push"
        }
      ]
    }
  ]
} as const;
export const MIX_A_DATA = [
  "h04A",
  "h05B",
  "h14A",
  "h21A"
] as const;
export const MIX_B_DATA = [
  "h15A",
  "h22B",
  "h05B",
  "h14A"
] as const;
