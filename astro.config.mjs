import { defineConfig } from 'astro/config';
import fs from 'node:fs';
import path from 'node:path';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { imageSize } from 'image-size';

// ── rehype 插件：给正文图片注入 width/height ──
// 浏览器据此在图片加载前预留正确宽高比，消除加载时的布局跳动（CLS）。
// 只处理站内图片（src 以 / 开头，映射到 public/ 目录）；远程图与已带尺寸的不动。
function rehypeImageSize() {
  const walk = (node, file) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'element' && node.tagName === 'img') {
      const src = node.properties?.src;
      if (typeof src === 'string' && src.startsWith('/') &&
          !node.properties.width && !node.properties.height) {
        // content 渲染上下文里 file.cwd 不一定是项目根目录，回退 process.cwd()；
        // 中文文件名在 markdown 里常被写成 URL 编码形式，查找前先解码
        let decoded = src;
        try { decoded = decodeURIComponent(src); } catch { /* 已是明文 */ }
        const abs = path.join(file?.cwd || process.cwd(), 'public', decoded);
        try {
          const dim = imageSize(fs.readFileSync(abs));
          if (dim.width && dim.height) {
            node.properties.width = dim.width;
            node.properties.height = dim.height;
          }
        } catch { /* 图片缺失时静默跳过，不影响构建 */ }
      }
    }
    for (const child of node.children || []) walk(child, file);
  };
  return (tree, file) => { for (const child of tree.children || []) walk(child, file); };
}

export default defineConfig({
  // 站点规范地址。modusensus.space 由 Cloudflare → Vercel 服务；GitHub Pages 已解除该域绑定，根目录 CNAME 文件随之移除
  site: 'https://modusensus.space',
  // 如果仓库名不是 username.github.io，需要设置 base
  // base: '/blog/',
  integrations: [mdx({ rehypePlugins: [rehypeImageSize] }), sitemap()],
  vite: {
    // giscus 自定义主题 CSS（public/giscus/）会被 giscus.app 跨域 fetch，
    // 需要 CORS 头；GitHub Pages 生产环境自带 ACAO:*，这里补齐本地 dev/preview
    server: { headers: { 'Access-Control-Allow-Origin': '*' } },
    preview: { headers: { 'Access-Control-Allow-Origin': '*' } },
  },
});
