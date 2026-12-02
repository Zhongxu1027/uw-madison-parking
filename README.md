# UW–Madison 校园停车查询

[打开停车网站](https://zhongxu1027.github.io/uw-madison-parking/)

网站首次访问时显示英文，可在顶部切换到中文。浏览器会记住上次的语言选择。

输入校园楼名、街道地址或楼号，选择目的地后即可查看附近车库。新近记录有空位且允许访客入场的车库优先，同组内按直线距离排序。每个车库分别提供驾车到入口和从车库步行到目的地的 Google Maps 导航。

## 数据

楼宇名称、地址、坐标和入驻部门来自 [UW 官方地图楼宇接口](https://www.map.wisc.edu/api/v1/buildings)，收录范围与[学校楼宇目录](https://www.map.wisc.edu/buildings/)对应。停车数据来自 [UW 校园地图](https://www.map.wisc.edu/api/v1/parking)和[麦迪逊市停车部门](https://www.cityofmadison.com/parking/data/ramp-availability.json)。

网站由 GitHub Pages 托管。每分钟采集服务使用 Cloudflare Workers 免费版，通过 Cron Trigger 每分钟请求一次校方和市府接口。访客与定时任务共享同一份缓存。若其中一个来源暂时不可用，保留该来源上一次成功的记录及采集时间。市府的发布时间与网站采集时间分别显示。所有时间使用麦迪逊当地时间。

在仓库变量 `PARKING_API_URL` 配置并重新构建后，网页每分钟读取该接口。接口无法访问时，网页会将 Pages 静态备份标为更新失败，并保留已读到的较新数据。没有配置该变量时，网页沿用原来的 Pages 静态数据源。

### 部署分钟采集服务

在 Cloudflare Workers Free 账户运行以下命令。配置中的 SQLite Durable Object 保存最新记录；Cron 表达式为 `* * * * *`。

```sh
npm ci --prefix worker
npm run deploy --prefix worker
```

将部署输出的 HTTPS 地址加上 `/parking.json`，保存为 GitHub 仓库的 Actions 变量 `PARKING_API_URL`，然后运行 `Publish campus parking` 工作流。网站继续使用原来的 GitHub Pages 地址。

## 本地运行

使用 Node.js 24 或更新版本。

```sh
npm ci
npm run update:parking
npm run dev
```

刷新楼宇目录可运行 `npm run update:buildings`。运行 `npm test` 验证搜索、距离和导航，`npm run build` 生成可在项目子路径使用的 `dist/`。
