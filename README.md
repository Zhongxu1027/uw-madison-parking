# UW–Madison 校园停车查询

[打开停车网站](https://zhongxu1027.github.io/uw-madison-parking/)

网站首次访问时显示英文，可在顶部切换到中文。浏览器会记住上次的语言选择。

输入校园楼名、街道地址或楼号，选择目的地后即可查看附近车库。新近记录有空位且允许访客入场的车库优先，同组内按直线距离排序。每个车库分别提供驾车到入口和从车库步行到目的地的 Google Maps 导航。

## 数据

楼宇名称、地址、坐标和入驻部门来自 [UW 官方地图楼宇接口](https://www.map.wisc.edu/api/v1/buildings)，收录范围与[学校楼宇目录](https://www.map.wisc.edu/buildings/)对应。停车数据来自 [UW 校园地图](https://www.map.wisc.edu/api/v1/parking)和[麦迪逊市停车部门](https://www.cityofmadison.com/parking/data/ramp-availability.json)。

GitHub Actions 在推送到 main、手动运行，以及约每 5 分钟的计划任务中获取数据并发布静态网站。GitHub 可能延后计划任务。页面每分钟检查最新记录，使用麦迪逊当地时间展示数据时间。超过 15 分钟的记录标记为旧数据。数据源出错时保留上次成功记录及其时间，车库位置和路线仍然可用。

## 本地运行

使用 Node.js 24 或更新版本。

```sh
npm ci
npm run update:parking
npm run dev
```

刷新楼宇目录可运行 `npm run update:buildings`。运行 `npm test` 验证搜索、距离和导航，`npm run build` 生成可在项目子路径使用的 `dist/`。
