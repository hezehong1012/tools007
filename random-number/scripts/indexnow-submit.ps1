# IndexNow 双端点提交脚本（ja-ransu-generator.driflyn.com）
# 提交 sitemap 全部 URL 到 Bing 直连 + IndexNow 统一入口（分发 Bing/Yandex/Naver/Seznam）
# 用法：pwsh ./scripts/indexnow-submit.ps1
# 依赖：key 文件已部署到站点根目录（{key}.txt）

$ErrorActionPreference = 'Stop'

$Site = 'https://ja-ransu-generator.driflyn.com'
$Host_ = 'ja-ransu-generator.driflyn.com'
$Key = 'e0c60f22af654bd083544491519e71db'
$KeyLocation = "$Site/$Key.txt"

# 从线上 sitemap 提取全部 URL
$sm = Invoke-RestMethod -Uri "$Site/sitemap.xml" -TimeoutSec 30
$urls = @($sm.urlset.url.loc)
if ($urls.Count -eq 0) { throw 'sitemap 中未提取到 URL' }

$body = @{
    host        = $Host_
    key         = $Key
    keyLocation = $KeyLocation
    urlList     = $urls
} | ConvertTo-Json -Depth 5

$endpoints = @(
    'https://www.bing.com/indexnow',
    'https://api.indexnow.org/indexnow'
)

Write-Output "准备提交 $($urls.Count) 个 URL，key=$($Key.Substring(0,8))…"
Write-Output ''

foreach ($ep in $endpoints) {
    try {
        $resp = Invoke-WebRequest -Uri $ep -Method Post `
            -ContentType 'application/json; charset=utf-8' `
            -Body $body -UseBasicParsing -TimeoutSec 60 `
            -SkipHttpErrorCheck
        $statusCode = [int]$resp.StatusCode
        $text = $resp.Content
        Write-Output "端点: $ep"
        Write-Output "  HTTP $statusCode"
        if ($text) { Write-Output "  响应: $text" }
        switch ($statusCode) {
            200 { Write-Output '  含义: 200 OK — key 校验通过，URL 已成功提交' }
            202 { Write-Output '  含义: 202 Accepted — 已接收，key 待校验（正常状态，非失败，勿重发）' }
            400 { Write-Output '  含义: 400 Bad Request — 格式错误或 key/域名不匹配' }
            403 { Write-Output '  含义: 403 Forbidden — key 校验失败（key 文件不可访问或内容不符）' }
            422 { Write-Output '  含义: 422 Unprocessable — URL 不属于该 host 或格式不合法' }
            429 { Write-Output '  含义: 429 Too Many Requests — 提交过于频繁，需退避' }
        }
    } catch {
        Write-Output "端点: $ep"
        Write-Output "  请求异常: $($_.Exception.Message)"
    }
    Write-Output ''
}
