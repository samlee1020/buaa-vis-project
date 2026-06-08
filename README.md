# 职数镜像

基于 Python、Flask 和 D3.js 的匿名招聘市场多变量可视分析项目。

## 功能

- 职位与企业长尾结构
- 标准化月薪分布
- 经验/学历分类薪资四分位比较
- 城市与行业的规模、薪资和职位多样性分析
- PCA + K-Means 群体聚类
- 散点图、聚类图和画像面板联动

## 运行

在 `project` 目录执行：

```powershell
pip install -r requirements.txt
npm install
python scripts/prepare_data.py
python app.py
```

浏览器访问：

```text
http://127.0.0.1:8000
```

项目使用本地 D3 依赖，不依赖 CDN。

## Docker Compose 部署

生产部署只使用预处理后的 `data/dashboard.json`，不需要上传
`JobWanted.xlsx`。Docker 构建上下文也会通过 `.dockerignore` 排除所有
Excel 文件。

服务器需要安装 Docker Engine 和 Docker Compose 插件，并使用服务器上已有的
Nginx 反向代理。建议放在：

```text
/opt/vis-project/
```

在服务器上创建目录：

```bash
sudo mkdir -p /opt/vis-project
sudo chown -R "$USER":"$USER" /opt/vis-project
```

上传项目时至少包含：

```text
app.py
compose.yaml
Dockerfile
package.json
package-lock.json
requirements-runtime.txt
deploy/nginx.conf
templates/
static/
data/dashboard.json
```

不要上传：

```text
JobWanted.xlsx
node_modules/
scripts/
```

在服务器项目目录执行：

```bash
cd /opt/vis-project
docker compose up -d --build
```

应用默认只监听宿主机的 `127.0.0.1:9001`，不会把 Gunicorn 直接暴露到公网。
如果该端口已被占用，可以改用其他本地端口：

```bash
APP_PORT=9002 docker compose up -d --build
```

此时 Nginx 配置中的上游端口也要改成 `9002`。

将 `deploy/nginx.conf` 复制到服务器现有的 Nginx 配置目录：

```bash
sudo cp deploy/nginx.conf /etc/nginx/conf.d/job-visualization.conf
sudo nginx -t
sudo systemctl reload nginx
```

Nginx 默认监听公网 `9000` 端口，部署后可通过以下地址访问：

```text
http://39.106.15.85:9000
```

请在云服务器安全组和系统防火墙中放行 TCP `9000`。

如果使用的是 Debian/Ubuntu 的 `sites-available` 结构，可以改为：

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/job-visualization
sudo ln -s /etc/nginx/sites-available/job-visualization /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

查看状态和日志：

```bash
docker compose ps
docker compose logs -f
```

更新 `data/dashboard.json` 后重新构建：

```bash
docker compose up -d --build
```

停止服务：

```bash
docker compose down
```

部署结构为公网 `:9000` → 宿主机 Nginx → `127.0.0.1:9001` → Docker
中的 Gunicorn → Flask。云服务器安全组只需为本项目开放 `9000`，不要开放
后端端口 `9001`。正式使用域名时，可在宿主机 Nginx 中配置 HTTPS。

## 数据说明

原始数据使用项目根目录中的：

```text
JobWanted.xlsx
```

`scripts/prepare_data.py` 会直接读取该文件的 `second_data` 工作表，并生成
`data/dashboard.json`。城市、行业、职位、经验和学历均为匿名代码，项目不会将其映射为真实名称。

## 汇报

围绕“市场集中度、薪资差异、群体结构”组织汇报，不按页面功能逐项介绍。

1. **数据与口径**：说明数据规模、匿名字段限制和薪资标准化方法。
2. **市场集中度**：使用排名—频次曲线说明职位和企业的长尾分布。
3. **薪资差异**：结合总体分布和分类四分位图，比较不同经验、学历代码的薪资区间。
4. **群体结构**：选择两个具有代表性的城市或行业代码，对比招聘规模、薪资、职位多样性和要求构成。
5. **相似性分析**：说明 PCA 用于降维展示、K-Means 用于划分结构相近的招聘群体。
6. **结论与限制**：总结集中度、薪资区间和群体异质性，不将匿名代码解释为真实地区或行业。

现场操作建议固定为一条路径：切换长尾分析对象，查看经验或学历薪资差异，进入城市群体视图，选择两个散点并比较画像。汇报时应引用页面中的具体统计量，避免只描述图表外观。
