import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../src/core/store/store.ts';
import { normalizeProject } from '../../src/core/model/schema.ts';

function toBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
import {
  applyMarkdownImportToStore,
  buildMarkdownExport,
  collectMediaRefs,
  createSlugger,
  encodeWebDest,
  escapeHeadingTitle,
  escapeMarkdownBody,
  expandExportSelectionForLinks,
  exportMarkdown,
  inspectMarkdownFolderEntries,
  inspectMarkdownZipEntries,
  parseMarkdown,
  precheckMarkdownExport,
  prepareMarkdownImport,
  safeMdName,
  sanitizeWebTarget,
  unescapeHeadingTitle,
  unescapeMarkdownBody,
} from '../../src/core/markdown/index.ts';

describe('unit-markdown: 纯 Markdown 导出、链接预检、三级包识别与导入往返 (R-11.1 ~ R-11.4)', () => {
  it('锚点生成、重名加 -1/-2、安全文件名（含 Windows 保留名）与正文结构字符无损转义', () => {
    const slugger = createSlugger();
    assert.equal(slugger.next('第一章：开端 & 伏笔！'), '第一章开端-伏笔');
    assert.equal(slugger.next('第一章：开端 & 伏笔！'), '第一章开端-伏笔-1');
    assert.equal(slugger.next('第一章：开端 & 伏笔！'), '第一章开端-伏笔-2');
    assert.equal(slugger.next('???'), 'section');

    assert.equal(safeMdName('CON', '默认'), '_CON');
    assert.equal(safeMdName('a/b:c*d?.md', '默认').includes('/'), false);

    const trickyBody = [
      '# 这不是标题',
      '> 时刻：这不是时刻字段',
      '![这不是媒体](fake.png)',
      '```js',
      '# 围栏里的井号',
      '```',
      '- 普通列表项',
    ].join('\n');
    const escaped = escapeMarkdownBody(trickyBody);
    assert.ok(!/^# /m.test(escaped), '转义后行首不应裸露 ATX 标题 #');
    assert.equal(unescapeMarkdownBody(escaped), trickyBody);
  });

  it('四种导出形态（单轴无媒体 .md、单轴有媒体文件夹、页面级文件夹、项目级文件夹）与第 7 层降级', async () => {
    const s = createStore();
    s.setProjectTitle('史诗项目');
    const p1 = s.activePage().id;
    s.setPageTitle(p1, '第一卷');
    const ax1 = s.activePage().axes[0]!.id;
    s.setAxisTitle(ax1, '主线');

    // 建 7 层嵌套树测试 H1-H6 与第 7 层降级为 H6 正文
    let cur = s.addNodeToAxis(ax1)!;
    s.setField(cur, 'title', '第1层');
    s.setField(cur, 'time', '2026-01-01');
    s.setField(cur, 'body', '# 正文里的井号不会变标题');
    for (let d = 2; d <= 7; d++) {
      cur = s.addChild(cur)!;
      s.setField(cur, 'title', `第${d}层`);
      if (d === 7) s.setField(cur, 'body', '深层降级正文');
    }

    // 1. 单轴无媒体 -> 单个 .md，不含任何 HTML
    const singleMd = buildMarkdownExport(s.project, [ax1]);
    assert.equal(singleMd.kind, 'md');
    if (singleMd.kind === 'md') {
      assert.equal(singleMd.fileName, '主线.md');
      assert.ok(!/<a\b|<!--/.test(singleMd.text), '纯 Markdown 不得含 HTML');
      assert.ok(singleMd.text.includes('###### 第6层'));
      assert.ok(!singleMd.text.includes('####### '), '不应出现 7 个井号');
      assert.ok(singleMd.text.includes('**第7层**'), '第 7 层应加粗降级进 H6 正文');
    }

    // 2. 给第 1 层加一张嵌入图片 -> 单轴有媒体 -> 根目录 md + assets/ 的 zip
    const rootNodeId = s.activePage().axes[0]!.nodes[0]!;
    const fakePng = toBytes('PNG_BINARY_DATA');
    const { id: assetId } = s.addAsset(
      { name: 'cover.png', mime: 'image/png', mode: 'embed' },
      rootNodeId
    );
    s.setMediaCaption(rootNodeId, 0, '封面图注');

    const singleWithMedia = await exportMarkdown(s.project, [ax1], (id) =>
      id === assetId ? fakePng : null
    );
    assert.equal(singleWithMedia.kind, 'folder');
    if (singleWithMedia.kind === 'folder') {
      assert.equal(singleWithMedia.folderName, '主线');
      assert.ok(singleWithMedia.entries.some((e) => e.name === '主线.md'));
      assert.ok(singleWithMedia.entries.some((e) => e.name.startsWith('assets/')));
      assert.equal(inspectMarkdownZipEntries(singleWithMedia.entries).level, 'axis');
    }

    // 3. 同页加第二条时间轴 -> 页面级目录
    const ax2 = s.addAxis(p1, '支线')!;
    const nAx2 = s.addNodeToAxis(ax2)!;
    s.setField(nAx2, 'title', '支线起点');
    const pageExport = await exportMarkdown(s.project, [ax1, ax2], (id) =>
      id === assetId ? fakePng : null
    );
    assert.equal(pageExport.kind, 'folder');
    if (pageExport.kind === 'folder') {
      assert.equal(pageExport.folderName, '第一卷');
      assert.equal(inspectMarkdownZipEntries(pageExport.entries).level, 'page');
    }

    // 4. 新增第二页并跨页导出 -> 项目级目录
    const p2 = s.addPage('第二卷');
    const ax3 = s.findPage(p2)!.axes[0]!.id;
    s.setAxisTitle(ax3, '终章');
    const nAx3 = s.addNodeToAxis(ax3)!;
    s.setField(nAx3, 'title', '大结局');
    // 跨页链接：第一卷主线 -> 第二卷终章大结局
    s.addLink(rootNodeId, { type: 'node', target: nAx3, label: '直达结局' });

    // 范围外链接预检：只勾 ax1 时，应检出指向 ax3 的范围外链接，且支持一键扩展把 ax3 加入
    const pre = precheckMarkdownExport(s.project, [ax1]);
    assert.equal(pre.warnings.length, 1);
    assert.equal(pre.warnings[0]?.resolvableByExpanding, true);
    const expanded = expandExportSelectionForLinks(s.project, [ax1]);
    assert.ok(expanded.axisIds.includes(ax3));
    assert.equal(expanded.warnings.length, 0);

    // 指向未归类节点的链接无法靠扩轴解决
    const unfiledNode = s.addUnfiled(p1)!;
    s.setField(unfiledNode, 'title', '草稿碎片');
    s.addLink(nAx2, { type: 'node', target: unfiledNode, label: '看未归类' });
    const preUnfiled = precheckMarkdownExport(s.project, [ax2]);
    assert.equal(preUnfiled.unresolvableWarnings.length, 1);

    // 完整跨页导出 -> 导入往返验证
    const projExport = await exportMarkdown(s.project, [ax1, ax3], (id) =>
      id === assetId ? fakePng : null
    );
    assert.equal(projExport.kind, 'folder');
    if (projExport.kind === 'folder') {
      const source = inspectMarkdownZipEntries(projExport.entries);
      assert.equal(source.level, 'project');
      const prepared = prepareMarkdownImport(source);

      const targetStore = createStore(); // 初始空白页
      assert.equal(targetStore.isInitialBlank(), true);
      const applied = applyMarkdownImportToStore(targetStore, prepared, { mode: 'append' });
      assert.equal(targetStore.project.pages.length, 2, '初始空白页追加导入应直接替换空白页而非多留一页空页');
      assert.equal(applied.embeddedAssets.size, 1);

      // 验证跨页节点链接在重生成全新 ID 后仍然精确接上！
      const importedP1Root = targetStore.project.pages[0]!.axes[0]!.nodes[0]!;
      const importedP2Target = targetStore.project.pages[1]!.axes[0]!.nodes[0]!;
      assert.notEqual(importedP1Root, rootNodeId);
      assert.equal(
        targetStore.findNode(importedP1Root)?.links[0]?.target,
        importedP2Target,
        '导入后跨页相对锚点链接必须重映射到新节点 ID'
      );

      // 一步撤销回初始空白页
      assert.ok(targetStore.undo());
      assert.equal(targetStore.isInitialBlank(), true);
    }
  });

  it('普通 Markdown 解析：忽略代码围栏内 #、前言节点、跳级标题挂最近上级、独立媒体行二选一策略', () => {
    const md = [
      '这是第一个标题之前的前言段落。',
      '',
      '# 顶层章节',
      '',
      '```markdown',
      '# 代码块里的假标题',
      '![代码块里的假图片](code.png)',
      '```',
      '',
      '![独立插图](diagram.png)',
      '',
      '#### 跳级子标题',
      '',
      '正文内容。',
    ].join('\n');

    const mediaRefs = collectMediaRefs(md);
    assert.equal(mediaRefs.length, 1, '代码块外的独立图片行应被检出，代码块内的应忽略');
    assert.equal(mediaRefs[0]?.dest, 'diagram.png');

    const parsed = parseMarkdown(md, { extractBodyMedia: true });
    assert.equal(parsed.nodes.length, 2, '应包含「前言」与「顶层章节」两个顶层节点');
    assert.equal(parsed.nodes[0]?.title, '前言');
    assert.equal(parsed.nodes[1]?.title, '顶层章节');
    assert.equal(parsed.nodes[1]?.children[0]?.title, '跳级子标题');

    // 策略 A：降级为普通正文
    const downgraded = prepareMarkdownImport(
      {
        level: 'axis',
        title: '笔记',
        pages: [{ title: '默认页', axes: [{ title: '笔记', path: '笔记.md', text: md, assets: {} }] }],
        warnings: [],
      },
      { bodyMedia: true, mediaStrategy: 'downgrade' }
    );
    assert.equal(Object.keys(downgraded.assets).length, 0);

    // 策略 B：提供本地文件字节按文件名匹配导入为 embed 素材
    const matched = prepareMarkdownImport(
      {
        level: 'axis',
        title: '笔记',
        pages: [{ title: '默认页', axes: [{ title: '笔记', path: '笔记.md', text: md, assets: {} }] }],
        warnings: [],
      },
      {
        bodyMedia: true,
        mediaStrategy: 'embed',
        mediaFiles: {
          'diagram.png': { name: 'diagram.png', bytes: toBytes('IMG'), mime: 'image/png' },
        },
      }
    );
    assert.equal(matched.embeddedAssets.size, 1);
  });

  it('BUG-P2-08(1)：4 空格缩进的 **链接：** / **媒体：** 正文导出再导入一字不差（长度 54）', () => {
    const body = 'intro\n\n    **链接：**\n\nafter label\n\n    **媒体：**\n\nend body';
    assert.equal(body.length, 54);

    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const n = s.addNodeToAxis(ax)!;
    s.setField(n, 'title', '缩进标签节点');
    s.setField(n, 'body', body);

    const exp = buildMarkdownExport(s.project, [ax]);
    assert.equal(exp.kind, 'md');
    if (exp.kind !== 'md') return;

    const parsed = parseMarkdown(exp.text);
    assert.equal(parsed.nodes.length, 1);
    assert.equal(parsed.nodes[0]?.body, body);
    assert.equal(parsed.nodes[0]?.body.length, 54);
    assert.equal(parsed.nodes[0]?.links.length, 0);
    assert.equal(parsed.nodes[0]?.media.length, 0);
  });

  it('BUG-P2-08(2) & P3-02：Web URL 控制字符清洗、括号对称还原与 http/https 协议白名单', () => {
    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const n = s.addNodeToAxis(ax)!;
    s.setField(n, 'title', '链接测试');

    // 危险协议在 addLink / setLink 中被拒绝
    assert.equal(s.addLink(n, { type: 'web', target: 'javascript:alert(1)', label: 'XSS' }), false);
    assert.equal(s.addLink(n, { type: 'web', target: 'data:text/html,<script>1</script>', label: 'Data' }), false);
    assert.equal(s.addLink(n, { type: 'web', target: 'java\tscript:alert(1)', label: 'TabXSS' }), false);
    assert.equal(s.addLink(n, { type: 'web', target: 'vbscript:msgbox(1)', label: 'VB' }), false);
    assert.equal(s.findNode(n)?.links.length, 0);

    // 含控制字符的合法 URL 被清洗，不会注入换行破坏 Markdown 结构
    assert.equal(
      s.addLink(n, { type: 'web', target: 'https://example.com/a\n# injected', label: '清洗测试' }),
      true
    );
    assert.equal(s.findNode(n)?.links[0]?.target, 'https://example.com/a# injected');
    assert.equal(sanitizeWebTarget('https://example.com/\r\n\tfoo'), 'https://example.com/foo');
    assert.equal(encodeWebDest('https://example.com/a\nb(c)'), 'https://example.com/ab%28c%29');

    // 含圆括号的维基 URL 往返精确保持原 URL，同时保留已有查询参数编码
    const wikiUrl = 'https://en.wikipedia.org/wiki/Foo_(bar)?q=%20test';
    assert.equal(s.addLink(n, { type: 'web', target: wikiUrl, label: 'Wiki' }), true);
    const exp = buildMarkdownExport(s.project, [ax]);
    assert.equal(exp.kind, 'md');
    if (exp.kind !== 'md') return;
    assert.ok(exp.text.includes('Foo_%28bar%29?q=%20test'), '导出时圆括号应编码为 %28/%29');

    const imported = prepareMarkdownImport({
      level: 'axis',
      title: '测试',
      pages: [{ title: '页', axes: [{ title: '轴', path: '轴.md', text: exp.text, assets: {} }] }],
      warnings: [],
    });
    const importedNode = Object.values(imported.nodes)[0]!;
    const wikiLink = importedNode.links.find((l) => l.label === 'Wiki');
    assert.equal(wikiLink?.target, wikiUrl);

    // 导入危险 scheme 不产生 web 链接，降级保留在正文并产生警告
    const badMd = [
      '# 危险链接节点',
      '',
      '**链接：**',
      '',
      '- [点我](javascript:alert(1))',
      '- [数据](data:text/html,hi)',
    ].join('\n');
    const badImported = prepareMarkdownImport({
      level: 'axis',
      title: '危险',
      pages: [{ title: '页', axes: [{ title: '轴', path: '轴.md', text: badMd, assets: {} }] }],
      warnings: [],
    });
    const badNode = Object.values(badImported.nodes)[0]!;
    assert.equal(badNode.links.length, 0);
    assert.ok(badNode.body.includes('点我〔失效链接：'));
    assert.ok(badNode.body.includes('数据〔失效链接：'));
    assert.ok(badImported.warnings.length >= 2);

    // normalizeProject 同样剔除危险协议并清洗控制字符
    const raw = JSON.parse(s.serialize()) as Record<string, unknown>;
    const rawNodes = raw.nodes as Record<string, { links: Array<{ type: string; target: string; label: string }> }>;
    rawNodes[n]!.links.push({ type: 'web', target: 'javascript:evil()', label: '坏' });
    rawNodes[n]!.links.push({ type: 'web', target: 'https://ok.example/\tpath', label: '好' });
    const norm = normalizeProject(raw);
    const normLinks = norm.project.nodes[n]!.links;
    assert.equal(normLinks.some((l) => l.label === '坏'), false);
    assert.equal(normLinks.find((l) => l.label === '好')?.target, 'https://ok.example/path');
  });

  it('BUG-P2-08(3)：标题字面反斜杠与 # 对称转义往返无损还原', () => {
    const titles = ['C:\\#tag \\#', '# 标题', 'a\\b', '末尾反斜杠 \\', '普通 # 结尾'];
    for (const t of titles) {
      assert.equal(unescapeHeadingTitle(escapeHeadingTitle(t)), t);
    }

    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const n = s.addNodeToAxis(ax)!;
    s.setField(n, 'title', 'C:\\#tag \\#');

    const exp = buildMarkdownExport(s.project, [ax]);
    assert.equal(exp.kind, 'md');
    if (exp.kind !== 'md') return;
    const parsed = parseMarkdown(exp.text);
    assert.equal(parsed.nodes[0]?.title, 'C:\\#tag \\#');
  });

  it('P3-12(2)：inspectMarkdownZipEntries 拦截反斜杠归一化后的重名冲突', () => {
    const entries = [
      { name: 'P\\a.md', bytes: toBytes('# 甲\n') },
      { name: 'P\\assets\\p.png', bytes: toBytes('1') },
      { name: 'P/a.md', bytes: toBytes('# 乙\n') },
      { name: 'P/assets/p.png', bytes: toBytes('2') },
    ];
    assert.throws(
      () => inspectMarkdownZipEntries(entries),
      /所选文件夹或归档内存在路径冲突的重复文件/
    );
  });

  function importExportedEntries(
    entries: ReadonlyArray<{ name: string; bytes: Uint8Array }>,
    mediaStrategy: 'embed' | 'downgrade' = 'embed',
  ) {
    const source = inspectMarkdownFolderEntries(
      entries as Array<{ name: string; bytes: Uint8Array }>,
    );
    const prepared = prepareMarkdownImport(source, { mediaStrategy });
    const target = createStore();
    applyMarkdownImportToStore(target, prepared, { mode: 'append' });
    return target;
  }

  it('往返对称性：失效链接块级转义、Windows 反斜杠与 .md 相对 file 链接无损还原', () => {
    // 失效链接 label 含 "# " 不得注入标题节点
    const s1 = createStore();
    const ax1 = s1.activePage().axes[0]!.id;
    const n1 = s1.addNodeToAxis(ax1)!;
    s1.setField(n1, 'title', '主根');
    const p2 = s1.addPage('外部页');
    const ax2 = s1.findPage(p2)!.axes[0]!.id;
    const n2 = s1.addNodeToAxis(ax2)!;
    s1.setField(n2, 'title', '外部目标');
    s1.addLink(n1, { type: 'node', target: n2, label: '# 注入标题' });
    const c1 = s1.addChild(n1)!;
    s1.setField(c1, 'title', '主根下的子节点');

    const out1 = buildMarkdownExport(s1.project, [ax1], () => null);
    const entries1 =
      out1.kind === 'md'
        ? [{ name: out1.fileName, bytes: toBytes(out1.text) }]
        : out1.entries;
    const imported1 = importExportedEntries(entries1, 'downgrade');
    const titles1 = Object.values(imported1.content.nodes).map((n) => n.title);
    assert.deepEqual(titles1.filter((t) => t.startsWith('注入标题')), []);
    assert.ok(titles1.includes('主根') && titles1.includes('主根下的子节点'));

    // 相对 Windows 反斜杠 file 链接、相对 .md file 链接、web 与绝对路径链接往返
    const s2 = createStore();
    const ax = s2.activePage().axes[0]!.id;
    const nr = s2.addNodeToAxis(ax)!;
    s2.setField(nr, 'title', '链接测试');
    s2.addLink(nr, { type: 'file', target: 'sub\\a.pdf', label: '相对文件' });
    s2.addLink(nr, { type: 'file', target: 'notes.md', label: '笔记文件' });
    s2.addLink(nr, { type: 'web', target: 'https://example.com/a_(b)?x=1', label: '官网[定稿]' });
    s2.addLink(nr, { type: 'file', target: 'D:\\绝对 路径\\报告.pdf', label: '本地PDF' });

    const out2 = buildMarkdownExport(s2.project, [ax], () => null);
    const entries2 =
      out2.kind === 'md'
        ? [{ name: out2.fileName, bytes: toBytes(out2.text) }]
        : out2.entries;
    const imported2 = importExportedEntries(entries2);
    const links2 = Object.values(imported2.content.nodes).flatMap((nd) => nd.links);
    assert.ok(links2.some((l) => l.type === 'file' && l.target === 'sub\\a.pdf'));
    assert.ok(links2.some((l) => l.type === 'file' && l.target === 'notes.md'));
    assert.ok(links2.some((l) => l.type === 'web' && l.target.includes('example.com/a_(b)')));
    assert.ok(links2.some((l) => l.type === 'file' && l.target === 'D:\\绝对 路径\\报告.pdf'));
  });

  it('往返对称性：非标准扩展名 MIME、空 caption、无冒号前缀 caption 与高风险正文块完整还原', () => {
    // 非标准扩展名 clip.dat 保留 video/mp4 MIME
    const sVid = createStore();
    const axVid = sVid.activePage().axes[0]!.id;
    const nVid = sVid.addNodeToAxis(axVid)!;
    sVid.setField(nVid, 'title', '视频节点');
    sVid.addAsset({ id: 'as_vid', name: 'clip.dat', mime: 'video/mp4', mode: 'embed' }, nVid);
    const outVid = buildMarkdownExport(sVid.project, [axVid], (id) =>
      id === 'as_vid' ? new Uint8Array([1, 2, 3, 4]) : null,
    );
    assert.equal(outVid.kind, 'folder');
    if (outVid.kind === 'folder') {
      const impVid = importExportedEntries(outVid.entries);
      const found = Object.values(impVid.content.assets).find((a) => a.name === 'clip.dat');
      assert.equal(found?.mime, 'video/mp4');
    }

    // 空 caption 往返仍为空串
    const sDoc = createStore();
    const axDoc = sDoc.activePage().axes[0]!.id;
    const nDoc = sDoc.addNodeToAxis(axDoc)!;
    sDoc.setField(nDoc, 'title', '附件节点');
    sDoc.addAsset({ id: 'as_doc', name: 'report.pdf', mime: 'application/pdf', mode: 'embed' }, nDoc);
    const outDoc = buildMarkdownExport(sDoc.project, [axDoc], (id) =>
      id === 'as_doc' ? new Uint8Array([10, 20, 30]) : null,
    );
    assert.equal(outDoc.kind, 'folder');
    if (outDoc.kind === 'folder') {
      const impDoc = importExportedEntries(outDoc.entries);
      const withMedia = Object.values(impDoc.content.nodes).filter((nd) => nd.media.length > 0);
      assert.equal(withMedia.length, 1);
      assert.equal(withMedia[0]!.media[0]!.caption, '');
    }

    // 无冒号 caption「视频教程」不被截断
    const sCap = createStore();
    const axCap = sCap.activePage().axes[0]!.id;
    const nCap = sCap.addNodeToAxis(axCap)!;
    sCap.setField(nCap, 'title', '附件节点');
    sCap.addAsset({ id: 'as_doc2', name: 'guide.pdf', mime: 'application/pdf', mode: 'embed' }, nCap);
    sCap.setMediaCaption(nCap, 0, '视频教程');
    const outCap = buildMarkdownExport(sCap.project, [axCap], (id) =>
      id === 'as_doc2' ? new Uint8Array([5, 6, 7]) : null,
    );
    assert.equal(outCap.kind, 'folder');
    if (outCap.kind === 'folder') {
      const impCap = importExportedEntries(outCap.entries);
      const cap = Object.values(impCap.content.nodes).find((nd) => nd.media.length > 0)?.media[0]?.caption;
      assert.equal(cap, '视频教程');
    }

    // 正文高风险块结构（4 空格缩进、仿标签、代码围栏）
    const sBody = createStore();
    const axBody = sBody.activePage().axes[0]!.id;
    const nBody = sBody.addNodeToAxis(axBody)!;
    const body = [
      '第一行正文',
      '    # 四空格缩进井号仍是正文',
      '**链接：**',
      '普通文字',
      '```text',
      '# 代码块里的井号',
      '```',
    ].join('\n');
    sBody.setField(nBody, 'title', '固定标题');
    sBody.setField(nBody, 'body', body);
    const outBody = buildMarkdownExport(sBody.project, [axBody], () => null);
    const entriesBody =
      outBody.kind === 'md'
        ? [{ name: outBody.fileName, bytes: toBytes(outBody.text) }]
        : outBody.entries;
    const impBody = importExportedEntries(entriesBody);
    assert.equal(Object.keys(impBody.content.nodes).length, 1);
    const rootId = impBody.content.pages[0]!.axes[0]!.nodes[0]!;
    const norm = (v: string): string => v.replace(/\s+$/gm, '').trim();
    assert.equal(norm(impBody.content.nodes[rootId]!.body), norm(body));
  });
});
