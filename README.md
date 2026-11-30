# 极光下的圣诞树

首次克隆后，在本目录运行 `npm ci` 安装依赖。随后在 Mac 上双击 `打开圣诞树.command`，或运行 `npm start` 后打开 [本机试玩](http://localhost:4188)。手部识别模型和六张示例照随项目提供。

- 鼠标拖动树旋转，滚轮缩放，点击彩色挂饰查看照片。
- 在页面右上角开启摄像头，左上角会显示镜像预览。先将张开的手掌放到预览中间，再微微偏左或偏右，保持在一侧就会持续旋转，回到中间即停。伸食指瞄准小光点，用拇指和食指捏合打开照片，分开后再捏合一次收起。
- 食指移到摄像头画面约三分之二处，准星就会到网页底部。短暂丢手时，准星停在最后的位置约 120 毫秒，期间暂停选点和捏合。
- 双掌张开，拉开或靠拢来缩放。收起一只手会停在当前倍率，再张开双掌时从当下的手掌间距继续。
- 放大到最大时，树上的粒子会铺成星尘带，挂饰、金铃和树顶星沿短光尾飞入夜空。靠拢双手、向下滚动或按减号，星星和挂饰会聚回树形。
- 右上角「设置」可以增减挂饰、逐个换照片或批量导入。「清空示例」腾出预置的挂饰位置。批量导入优先填空挂饰，多出来的照片会自动建节点。制作草稿保存在当前浏览器中。
- 「预览」进入收件人看到的画面。「导出离线 HTML」把已配置的照片、星空页面和手势模型放进一份文件。收件人用 Chrome 打开文件即可试玩，开启手势时需要授予摄像头权限。
- 触屏可以单指拖动旋转、双指缩放，点击挂饰查看照片。相机画面和上传的照片均在浏览器内处理。
- 手势阈值和旋转速度在 [src/gestures.js](src/gestures.js) 顶部的 `tuning` 中。
- 指尖和双手间距使用速度自适应滤波来降低移动时的拖尾。 [1€ Filter 作者说明](https://gery.casiez.net/1euro/)

## 素材来源

实时场景采用 Three.js，手部关键点由 Google MediaPipe Hand Landmarker 识别。 [MediaPipe 模型文档](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker)标题使用 Great Vibes，字体许可证在 `assets/great-vibes-OFL.txt`。

- 林间的极光，David Köhler。 [Unsplash](https://unsplash.com/photos/a-green-and-blue-aurora-over-a-snow-covered-forest-Uqh1XtNYhus)
- 雪地里的小屋，Rye Jessen。 [Unsplash](https://unsplash.com/photos/a-cabin-in-the-snow-GLOJ4NRWAyU)
- 雪落松林，Vladimir Vishnyakov。 [Unsplash](https://unsplash.com/photos/a-snow-covered-forest-filled-with-lots-of-trees-CyNylTimzAo)
- 白雪松林，Logan Weaver。 [Unsplash](https://unsplash.com/photos/snow-covered-pine-trees-in-a-winter-forest-wv3UcRikrpw)
- 圣诞灯火，Jakub Čihák。 [Unsplash](https://unsplash.com/photos/a-christmas-tree-with-lights-in-the-background-982lWKI5auQ)
- 雪夜里的一棵树，Janosch Diggelmann。 [Unsplash](https://unsplash.com/photos/a-snowy-landscape-with-a-tree-covered-in-snow-and-an-aurora-light-in-the-background-kV7NcU7oiV4)
