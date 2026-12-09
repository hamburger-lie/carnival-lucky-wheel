export default [
  {
    "path": "/group0",
    "name": "Group0",
    "component": () => import("@/layout/index.vue"),
    "redirect": "/work/people",
    "meta": {
      "title": "参与管理",
      "icon": "ep/user",
      "rank": 1
    },
    "children": [
      {path:'/work/people',name:'报名名单',component:()=>import('@/views/carnival/index.vue'),meta:{title:'报名名单',rank:1}},
      {
        "path": "/work/0-0",
        "name": "资质审核",
        "component": () => import("@/views/carnival/index.vue"),
        "meta": {
          "title": "资质审核",
          "rank": 2
        }
      },
      {
        "path": "/work/0-1",
        "name": "邀请记录",
        "component": () => import("@/views/carnival/index.vue"),
        "meta": {
          "roles":["admin"], "title": "邀请记录", "rank": 3
        }
      },
      {path:'/work/ranking',name:'裂变管理',component:()=>import('@/views/carnival/index.vue'),meta:{title:'裂变管理',roles:['admin'],rank:4}}
    ]
  },
  
  {
    "path": "/group2",
    "name": "Group2",
    "component": () => import("@/layout/index.vue"),
    "redirect": "/work/2-0",
    "meta": {
      "title": "奖品管理",
      "icon": "ep/present",
      "rank": 3
    },
    "children": [
      {
        "path": "/work/2-0",
        "name": "奖池库存",
        "component": () => import("@/views/carnival/index.vue"),
        "meta": {
          "roles": ["admin"],
          "title": "奖池库存",
          "rank": 1
        }
      }
    ]
  },
  {
    "path": "/group-exhibitor",
    "name": "GroupExhibitor",
    "component": () => import("@/layout/index.vue"),
    "redirect": "/work/2-2",
    "meta": {
      "title": "展商管理",
      "icon": "ep/office-building",
      "rank": 4
    },
    "children": [
      {
        "path": "/work/2-2",
        "name": "展商管理",
        "component": () => import("@/views/carnival/index.vue"),
        "meta": {
          "roles": ["admin"],
          "title": "展位与额度",
          "rank": 1
        }
      },
      {
        "path": "/work/2-3",
        "name": "成交核验",
        "component": () => import("@/views/carnival/index.vue"),
        "meta": {
          "roles": ["admin"],
          "title": "成交核验",
          "rank": 2
        }
      }
    ]
  },
  {
    "path": "/group3",
    "name": "Group3",
    "component": () => import("@/layout/index.vue"),
    "redirect": "/work/3-0",
    "meta": {
      "title": "运营设置",
      "icon": "ep/setting",
      "rank": 5
    },
    "children": [
      {
        "path": "/work/3-0",
        "name": "抽奖控制",
        "component": () => import("@/views/carnival/index.vue"),
        "meta": {
          "roles": ["admin"],
          "title": "抽奖控制",
          "rank": 1
        }
      },
      {path:'/work/staff',name:'账号管理',component:()=>import('@/views/carnival/index.vue'),meta:{title:'账号管理',roles:['admin'],rank:2}}
    ]
  },
  {
    "path": "/group-export",
    "name": "GroupExport",
    "component": () => import("@/layout/index.vue"),
    "redirect": "/work/3-1",
    "meta": {
      "title": "数据导出",
      "icon": "ep/download",
      "rank": 6
    },
    "children": [
      {
        "path": "/work/3-1",
        "name": "数据导出",
        "component": () => import("@/views/carnival/index.vue"),
        "meta": {
          "title": "数据导出",
          "rank": 1
        }
      }
    ]
  }
] satisfies Array<RouteConfigsTable>;