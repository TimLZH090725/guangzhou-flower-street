# 行花街 · 广州越秀 2027

**从北京路的千年古道出发，穿过西湖路的双拱牌楼，挑一盆年桔，带回莲香楼给阿嫲。**

[在线游玩](https://timlzh090725.github.io/guangzhou-flower-street/game/)　·　[下载离线版](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Game.zip)　·　[制作过程](docs/Production.md)　·　[Blender 工程](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Blender.zip)　·　[English](README.en.md)

[![游戏实录中的北京路，玩家身穿红色短褂，正从五羊花坛旁走向牌楼](media/game.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/walkthrough.mp4)

我想把广州人过年前的习惯做成一款可以自己走、自己挑、自己带一份心意回家的游戏。玩家能在花档前停下来比较年花，也能穿过骑楼去喝茶。街角的灯光、档主递花的动作和手里那盆年桔，都要经得起玩家绕到另一边看。

这是一个独立创作的羊年花市方案。街区参考广州北京路、西湖路和教育路的历史资料及花市平面图，路线经过压缩。牌楼、五羊花坛、店铺陈设和人物故事是创作设计。

## 三段一分钟视频

点击封面播放。三个网页预览均为 1080p60，原画质文件可从 GitHub Releases 下载。

| 游戏实录 | 从建模到成片 | 花市漫游审片 |
| --- | --- | --- |
| [![游戏里走到年桔档，向添叔买年桔](media/stalls.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/walkthrough.mp4) | [![五羊迎春制作片，展示双拱牌楼的白模与装配步骤](media/assembly.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/making.mp4) | [![黄昏里的越秀西湖花市牌楼，两边有木棉和羊角纹](media/gate.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/tour.mp4) |
| [播放](https://timlzh090725.github.io/guangzhou-flower-street/media/walkthrough.mp4) · [原片](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Walkthrough-60s.mp4) | [播放](https://timlzh090725.github.io/guangzhou-flower-street/media/making.mp4) · [原片](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Making.mp4) | [播放](https://timlzh090725.github.io/guangzhou-flower-street/media/tour.mp4) · [原片](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Tour-Review-HD.mp4) |
| 逛花档、系红绸、穿花快跑、交桔领奖 | 从街区平面、牌楼装配到抱桔走路和灯光 | 17 个镜头从北京路走到教育路口，保留当时的审片版本 |

更多细节可看 [4K 牌楼片段](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Native-Gate-UHD.mp4) · [抱桔步态](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Walking.mp4) · [茶楼端杯](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Teacup.mp4) · [游戏里买凉茶](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Tea-Study.mp4)。

## 开始行花街

用支持 WebGL 的 Chrome 或 Edge 打开[游戏](https://timlzh090725.github.io/guangzhou-flower-street/game/)。离线玩时，解压游戏包后打开其中的 `index.html`。仓库里的入口是 [game/index.html](game/index.html)，根目录的 [index.html](index.html) 是早期的程序化街景浏览器。

1. 用 **WASD** 移动，拖动鼠标环视，**C** 切换第一和第三人称。触屏可用左下摇杆。
2. 按 **R** 跟着任务走到五羊花坛，按 **E** 取景，空格拍照。去添叔的花档花 28 枚花钱买年桔。
3. 去木棉灯亭系上红绸，沿骑楼回莲香楼，把年桔交给阿嫲，领一只如意风车。
4. 按 **M** 找凉茶铺，点「带我去」，到柜台按 **E** 选「一碗凉茶」。也可以按 **J** 参加穿花快跑，在 46 秒里经过七个路标。

**F** 拍照，**G** 看相册，**B** 换装，**V** 开声音。首访各处能收集 18 枚花印。进度和照片保存在当前浏览器，花钱只在游戏内使用。初次打开会在本机解压模型。画面卡顿时按 **Esc** 选择「流畅」。[完整操作指南](game/Play-Guide.md)

## 一条街怎样变成游戏

| 建筑与空间 | 人物与动作 |
| --- | --- |
| ![从北京路到教育路的街区布局，标出五羊花坛、牌楼、花档与灯亭](media/plan.jpg) | ![同一位抱桔顾客的骨架、衣物形变和最终造型](media/gait.jpg) |
| 在 Blender 里先定街口、古道展示窗和通行空间，再搭建骑楼、花棚和牌楼。两道拱门都能走。 | 先校正鞋底接触和重心转移，再调整递花、牵手和端茶。把同一段动作从不同角度重看。 |
| ![街景审片中的莲香楼和骑楼下的茶客](media/arcade.jpg) | ![玩家在凉茶铺用右手握碗，左手托底](media/tea.jpg) |
| 电影用 Cycles 渲染，网页使用 Three.js r149。分别处理远景、玻璃、路面倒影和街灯。 | 游戏有 357 位非玩家角色，其中 193 位沿街走动。买茶时，玩家会先收好手里的物品，喝完再取回。 |

[图文制作过程](docs/Production.md) · [2027 电影迭代记录](film-2027/Iteration-Log.md) · [网页游戏 22 轮记录](game/Iteration-Log.md) · [端茶逐帧检查](film-2027/process/Teacup-Notes.md)

## 接下来想做的事

- **把选花变成送礼。** 玩家在花档挑花，到木棉灯亭选花器、调整枝条，再把贺卡带回莲香楼。想让每个人送给阿嫲的那束花都不一样。
- **让花档有自己的故事。** 试做一天档主，安排进货和摆花，听顾客说送给谁，再帮对方配花。把抽福签、写挥春和广府早茶放到街上对应的地点。
- **试做 UE5 写实街区。** 先做莲香楼门口到古道的一小段，检验雨后反射、骑楼暖光、行人避让和取杯动作。现有网页版本继续支持离线体验。

以上是后续设计。当前可玩的内容以[操作指南](game/Play-Guide.md)为准。欢迎通过 [Issues](https://github.com/TimLZH090725/guangzhou-flower-street/issues) 分享广州花市的记忆，或提交具体地点、操作步骤和设备信息，帮助改进街景和互动。

## 源码与工程

| 文件 | 用途 |
| --- | --- |
| [game/src](game/src) · [game/tools](game/tools) | 游戏逻辑、角色、相机、寻路、场景导出、打包与测试 |
| [game/README.md](game/README.md) | 从离线页提取三份资源并重建，或从 Blender 再导出 |
| [Blender 工程包](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Blender.zip) · [打开方法](docs/Blender.md) | 街区主工程、场地、装配、步态与端茶共五份工程，含音轨、分镜和独立机位 |
| [GitHub Releases](https://github.com/TimLZH090725/guangzhou-flower-street/releases/tag/v1.0.0) · [SHA-256](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Checksums.sha256) | 游戏包、工程包和七个视频原件 |

运行游戏无需安装依赖。修改网页后，在 `game/` 下用 Python 3 重新打包，用 Node.js 验证任务和寻路。

```sh
cd game
work=$(mktemp -d)
python3 tools/build.py "$work" --extract
python3 tools/build.py "$work" --page "$work/Rebuilt.html"
cmp index.html "$work/Rebuilt.html"
node tools/journeycheck.cjs
python3 tools/navcheck.py
```

原创代码采用 [MIT 许可](LICENSE)。模型、影像与声音的使用范围见[许可说明](NOTICE.md)，素材来源见[制作署名](film-2027/Credits.md)和 [Three.js 许可](game/Three-License.txt)。
