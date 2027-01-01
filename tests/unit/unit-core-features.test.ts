import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOBAL_UNFILED_ID } from '../../src/core/constants.ts';
import { createStore } from '../../src/core/store/store.ts';
import { safeFileName } from '../../src/core/utils/format.ts';
import { safeMdName } from '../../src/core/markdown/slug.ts';
import { excerpt, keywords, searchNodes } from '../../src/core/search/search.ts';
import {
  applyParsedOutlineToStore,
  buildOutlineTree,
  classifyPasteText,
  decodeNodeClipMarker,
  encodeNodeClipMarker,
} from '../../src/core/paste/parse-paste.ts';
import {
  SHORTCUT_ACTIONS,
  comboFromEvent,
  defaultShortcutBindings,
  matchShortcutAction,
  normalizeCombo,
  validateShortcutBinding,
} from '../../src/core/settings/shortcuts.ts';
import {
  allowedConnectorsForView,
  effectiveConnectorForView,
  viewOrientation,
} from '../../src/core/utils/color.ts';
import {
  InvalidSettingsError,
  MAX_FONTS,
  MAX_FONT_BYTES,
  computePrintTypographyPt,
  defaultAppSettings,
  normalizeAppSettings,
  parseAppSettingsJson,
  recommendedMultiWindowCap,
  recommendedSplitMaxPanes,
  resolveEffectiveSplitCap,
  resolveEffectiveWindowCap,
  serializeAppSettings,
} from '../../src/core/settings/settings.ts';

describe('unit-core (part 2): 搜索、粘贴五级分流、快捷键与设置校验 (R-03.5, R-07.4, R-13.1~13.3)', () => {
  it('searchNodes：多关键词跨字段 AND、当前页优先、字段权重排序与上下文摘要', () => {
    const s = createStore();
    const p1 = s.activePage().id;
    const ax1 = s.activePage().axes[0]!.id;

    const nBody = s.addNodeToAxis(ax1)!;
    s.setField(nBody, 'title', '普通节点');
    s.setField(nBody, 'body', '这里提到了开场灯光与地板材质细节');

    const nTitle = s.addNodeToAxis(ax1)!;
    s.setField(nTitle, 'title', '开场镜头');
    s.setField(nTitle, 'time', '09:30 地板机位');

    const p2 = s.addPage('第二页');
    const ax2 = s.findPage(p2)!.axes[0]!.id;
    const nOtherPage = s.addNodeToAxis(ax2)!;
    s.setField(nOtherPage, 'title', '开场 地板 全在标题里');

    // 切回第一页：当前页结果必须排在其他页之前；同在第一页时标题+时刻命中 (0+20=20) 排在仅正文命中 (40) 之前
    s.setActivePage(p1);
    const hits = searchNodes(s.content, p1, '开场  地板', { scope: 'all' });
    assert.equal(hits.length, 3);
    assert.equal(hits[0]?.nodeId, nTitle, '当前页标题+时刻跨字段组合命中应排第一');
    assert.equal(hits[1]?.nodeId, nBody, '当前页正文命中应排第二');
    assert.equal(hits[2]?.nodeId, nOtherPage, '非当前页即使标题全命中也排在当前页之后');

    const pageOnlyHits = searchNodes(s.content, p1, '开场 地板', { scope: 'page' });
    assert.equal(pageOnlyHits.length, 2);

    const ex = excerpt('前缀文字'.repeat(10) + '核心关键词位置' + '后缀文字'.repeat(20), keywords('关键词'));
    assert.ok(ex.includes('核心关键词'));
    assert.ok(ex.startsWith('…'));
  });

  it('classifyPasteText & applyParsedOutlineToStore：五级文本分流与大纲单步撤销建树', () => {
    // 1. 节点剪贴板标记
    const marker = encodeNodeClipMarker(['nd_1', 'nd_2']);
    const cNodes = classifyPasteText(marker);
    assert.equal(cNodes.kind, 'nodes');
    if (cNodes.kind === 'nodes') assert.deepEqual(cNodes.ids, ['nd_1', 'nd_2']);

    // 2. 网址（含裸域名自动补 https://，排除盘符路径）
    const cUrl1 = classifyPasteText('  https://example.com/a/b  ');
    assert.deepEqual(cUrl1, { kind: 'url', url: 'https://example.com/a/b' });
    const cUrl2 = classifyPasteText('docs.example.org/guide');
    assert.deepEqual(cUrl2, { kind: 'url', url: 'https://docs.example.org/guide' });

    // 3. 本地文件路径（Windows 盘符 / UNC / Unix）
    assert.deepEqual(classifyPasteText('D:\\素材\\分镜01.pdf'), {
      kind: 'path',
      path: 'D:\\素材\\分镜01.pdf',
    });
    assert.deepEqual(classifyPasteText('\\\\nas-server\\share\\clip.mp4'), {
      kind: 'path',
      path: '\\\\nas-server\\share\\clip.mp4',
    });
    assert.deepEqual(classifyPasteText('/Users/demo/notes.md'), {
      kind: 'path',
      path: '/Users/demo/notes.md',
    });

    // 4. 缩进大纲（混合半角空格、全角空格、Tab 与列表前缀） vs 普通多行段落
    const plainParagraph = classifyPasteText('第一段普通文字\n第二段没有缩进也没有列表符号');
    assert.equal(plainParagraph.kind, 'text', '无缩进无列表符的多行普通段落不得误判为大纲');

    const outlineText = [
      '- 第一幕',
      '  - 场次 A',
      '\t- 镜头 1',
      '\u3000- 场次 B',
      '- 第二幕',
    ].join('\n');
    const cOutline = classifyPasteText(outlineText);
    assert.equal(cOutline.kind, 'outline');

    const s = createStore();
    const ax = s.activePage().axes[0]!.id;
    const host = s.addNodeToAxis(ax)!;
    s.setField(host, 'title', '宿主');
    s.markSaved('file');

    if (cOutline.kind === 'outline') {
      const res = applyParsedOutlineToStore(s, host, cOutline.rows);
      assert.equal(res.count, 5);
      const hostNode = s.findNode(host)!;
      assert.equal(hostNode.children.length, 2, '宿主下应挂第一幕、第二幕两个一级子节点');
      const act1 = s.findNode(hostNode.children[0]!)!;
      assert.equal(act1.title, '第一幕');
      assert.equal(act1.children.length, 2, '第一幕下应挂场次 A、场次 B');
      const sceneA = s.findNode(act1.children[0]!)!;
      assert.equal(sceneA.children.length, 1, '场次 A 下应挂镜头 1');

      // 整批大纲必须一步撤销干净
      assert.equal(s.undo(), '粘贴大纲');
      assert.equal(s.findNode(host)!.children.length, 0);
      assert.equal(s.isDirty(), false);
    }
  });

  it('shortcuts：29 项命令、别名兼容、保留键黑名单、风险提示与冲突检测', () => {
    assert.equal(SHORTCUT_ACTIONS.length, 29);
    const bindings = defaultShortcutBindings();
    assert.equal(bindings['view.splitRight'], 'Ctrl+\\');

    // Ctrl++ 归一到 Ctrl+=；Ctrl+F 为 canvas.focus 默认键；Ctrl+Shift+Z 作为 edit.redo 别名
    assert.equal(normalizeCombo('ctrl++'), 'Ctrl+=');
    assert.equal(
      comboFromEvent({ key: '+', ctrlKey: true, shiftKey: true }),
      'Ctrl+='
    );
    assert.equal(
      matchShortcutAction({ key: 'f', ctrlKey: true }, bindings),
      'canvas.focus'
    );
    assert.equal(
      matchShortcutAction({ key: 'Z', ctrlKey: true, shiftKey: true }, bindings),
      'edit.redo'
    );

    // 浏览器保留键与内置 Alt+1..9 收藏快跳拒绝
    const reserved = validateShortcutBinding('project.open', 'Ctrl+W', bindings);
    assert.equal(reserved.ok, false);
    if (!reserved.ok) assert.equal(reserved.code, 'reserved');
    const altDigit = validateShortcutBinding('project.open', 'Alt+1', bindings);
    assert.equal(altDigit.ok, false);
    if (!altDigit.ok) assert.equal(altDigit.code, 'reserved');

    // 全局命令不允许单键
    const noMod = validateShortcutBinding('project.save', 'S', bindings);
    assert.equal(noMod.ok, false);
    if (!noMod.ok) assert.equal(noMod.code, 'modifier');

    // 画布命令允许单键
    const singleKeyOk = validateShortcutBinding('node.addAfter', 'Space', bindings);
    assert.equal(singleKeyOk.ok, true);

    // 冲突检测与风险标注
    const conflict = validateShortcutBinding('project.open', 'Ctrl+S', bindings);
    assert.equal(conflict.ok, false);
    if (!conflict.ok) {
      assert.equal(conflict.code, 'conflict');
      assert.equal(conflict.conflictAction, 'project.save');
    }

    const risky = validateShortcutBinding('project.new', 'Ctrl+N', bindings);
    assert.equal(risky.ok, true);
    if (risky.ok) assert.equal(risky.risky, true);
    assert.equal(bindings['project.new'], 'Ctrl+Shift+P');
    const newAction = SHORTCUT_ACTIONS.find((a) => a.id === 'project.new');
    assert.equal(newAction?.defaultKey, 'Ctrl+Shift+P');
    assert.equal(newAction?.risky, undefined);
  });

  it('settings：四角色排版夹紧、打印 pt 比例换算、字体上限过滤与 INVALID_SETTINGS 保护', () => {
    const def = defaultAppSettings();
    const ptDef = computePrintTypographyPt(def.typography.roles);
    assert.equal(ptDef.title, '11.50pt');
    assert.equal(ptDef.body, '11.00pt');
    assert.equal(ptDef.time, '9.50pt');

    // 坏 JSON 必须抛 InvalidSettingsError (code === 'INVALID_SETTINGS')
    assert.throws(
      () => parseAppSettingsJson('{ broken json '),
      (err: unknown) => err instanceof InvalidSettingsError && err.code === 'INVALID_SETTINGS'
    );
    assert.throws(
      () => parseAppSettingsJson('[]'),
      (err: unknown) => err instanceof InvalidSettingsError && err.code === 'INVALID_SETTINGS'
    );

    // 超界排版参数自动夹紧，非法或超量字体被过滤
    const manyFonts = Array.from({ length: MAX_FONTS + 10 }, (_, i) => ({
      id: `ft_${i}`,
      file: `f_${i}.ttf`,
      name: `字体${i}`,
      format: 'ttf',
      size: i === 0 ? MAX_FONT_BYTES + 1 : 1024, // 第 0 个超 30MB 应被剔除
      hash: `hash_${i}`,
      createdAt: '2026-12-20T00:00:00.000Z',
    }));

    const norm = normalizeAppSettings({
      typography: {
        roles: {
          ui: { fontId: 'ft_not_exist', size: 2, weight: 9999, lineHeight: 0.2 },
          title: { fontId: 'ft_1', size: 28, weight: 700, lineHeight: 1.5 },
        },
      },
      fonts: [
        { id: 'ft_bad_path', file: '../evil.ttf', name: '坏路径', format: 'ttf', size: 100, hash: 'h' },
        ...manyFonts,
      ],
      onboarding: { helpSeen: true },
    });

    assert.equal(norm.typography.roles.ui.size, 8);
    assert.equal(norm.typography.roles.ui.weight, 900);
    assert.equal(norm.typography.roles.ui.lineHeight, 1);
    assert.equal(norm.typography.roles.title.size, 28);
    assert.equal(norm.fonts.length, MAX_FONTS);
    assert.equal(norm.fonts.some((f) => f.id === 'ft_0'), false, '超过 30MB 的字体条目应被拒绝');
    assert.equal(norm.fonts.some((f) => f.id === 'ft_bad_path'), false, '含路径穿越的字体条目应被拒绝');
    assert.equal(norm.onboarding.helpSeen, true);

    const ptDouble = computePrintTypographyPt(norm.typography.roles);
    assert.equal(ptDouble.title, '23.00pt', '标题字号翻倍 (28/14) 时打印 pt 应等比翻倍为 23.00pt');

    const roundtrip = parseAppSettingsJson(serializeAppSettings(norm));
    assert.equal(roundtrip.typography.roles.title.size, 28);
  });

  it('P3-01, P3-07, P3-08, P3-09：快捷键别名与配置清洗、粘贴边界、Unicode 摘要与排版/字体校验', () => {
    // P3-01：validateShortcutBinding 拦截别名及 Ctrl+F5；normalizeAppSettings 清洗手改坏绑定
    const bindings = defaultShortcutBindings();
    assert.equal(validateShortcutBinding('project.open', 'Ctrl+F', bindings).ok, false);
    assert.equal(validateShortcutBinding('project.open', 'Ctrl+Shift+Z', bindings).ok, false);
    const f5Res = validateShortcutBinding('project.open', 'Ctrl+F5', bindings);
    assert.equal(f5Res.ok, false);
    if (!f5Res.ok) assert.equal(f5Res.code, 'reserved');

    const cleanedSettings = normalizeAppSettings({
      shortcuts: {
        'project.open': 'Ctrl+W',
        'project.save': 'A',
        'project.saveAs': 'Ctrl+Shift+P',
        'help.open': 'Ctrl+F',
      },
    });
    assert.equal(cleanedSettings.shortcuts['project.open'], 'Ctrl+O', '保留键 Ctrl+W 应回退默认值');
    assert.equal(cleanedSettings.shortcuts['project.save'], 'Ctrl+S', '全局无修饰单键 A 应回退默认值');
    assert.equal(cleanedSettings.shortcuts['project.saveAs'], 'Ctrl+Shift+S', '与默认键冲突应回退默认值');
    assert.equal(cleanedSettings.shortcuts['help.open'], 'Ctrl+H', '与固定别名冲突应回退默认值');

    // P3-07：粘贴分类边界
    assert.equal(classifyPasteText('notes.md').kind, 'text');
    assert.equal(classifyPasteText('report.pdf').kind, 'text');
    assert.deepEqual(classifyPasteText('/Users/张三/我的文档.md'), {
      kind: 'path',
      path: '/Users/张三/我的文档.md',
    });
    assert.equal(decodeNodeClipMarker('timeline-editor:node:'), null);
    assert.equal(classifyPasteText('timeline-editor:node:').kind, 'text');
    assert.deepEqual(decodeNodeClipMarker('timeline-editor:node:n1,n2'), ['n1', 'n2']);
    const outlineTree = buildOutlineTree([{ title: '异常深度', depth: Number.NaN }]);
    assert.equal(outlineTree.length, 1);
    assert.equal(outlineTree[0]?.depth, 0);

    // P3-08：土耳其语 İ 导致 toLowerCase() 长度膨胀时摘要定位依然精准
    const unicodeText = 'İ'.repeat(40) + 'TARGET_KEYWORD' + 'tail';
    const ex = excerpt(unicodeText, keywords('target_keyword'));
    assert.ok(ex.includes('TARGET_KEYWORD'), `摘要应包含 TARGET_KEYWORD，实际：${ex}`);

    // P3-09：null / 空字符串不强转为最小夹紧值；含冒号字体文件名被过滤
    const typoNorm = normalizeAppSettings({
      typography: {
        roles: {
          ui: { fontId: '', size: null, weight: '', lineHeight: '' },
        },
      },
      fonts: [
        { id: 'ft_colon', file: 'C:x.ttf', name: '冒号坏名', format: 'ttf', size: 100, hash: 'h' },
      ],
    });
    assert.equal(typoNorm.typography.roles.ui.size, 14);
    assert.equal(typoNorm.typography.roles.ui.weight, 400);
    assert.equal(typoNorm.typography.roles.ui.lineHeight, 1.6);
    assert.equal(typoNorm.fonts.some((f) => f.id === 'ft_colon'), false);
  });

  it('viewOrientation / allowedConnectorsForView / effectiveConnectorForView / preferences / store.setViewDefaults', () => {
    assert.equal(viewOrientation('vertical'), 'vertical');
    assert.equal(viewOrientation('horizontal'), 'horizontal');
    assert.equal(viewOrientation('fishbone'), 'fishbone');
    assert.equal(viewOrientation('unknown'), 'vertical');

    assert.deepEqual(allowedConnectorsForView('vertical'), [
      'curve',
      'rounded',
      'orthogonal',
      'straight',
    ]);
    assert.deepEqual(allowedConnectorsForView('horizontal'), ['rounded', 'orthogonal']);
    assert.deepEqual(allowedConnectorsForView('fishbone'), []);

    assert.equal(effectiveConnectorForView('vertical', 'curve'), 'curve');
    assert.equal(effectiveConnectorForView('horizontal', 'curve'), 'rounded');
    assert.equal(effectiveConnectorForView('horizontal', 'orthogonal'), 'orthogonal');
    assert.equal(effectiveConnectorForView('fishbone', 'straight'), 'straight');

    const prefDef = defaultAppSettings().preferences;
    assert.deepEqual(prefDef, {
      autoSave: true,
      defaultView: 'vertical',
      defaultConnector: 'curve',
      defaultTheme: 'default',
      assetStoragePolicy: 'threshold',
      assetThresholdMb: 50,
      authPromptPolicy: 'ondemand',
      appearance: 'light',
      canvasGrid: false,
      splitMaxPanes: 0,
      multiWindowMaxCount: 0,
    });

    // 分屏与多窗口屏幕尺寸默认上限与手动覆盖边界
    assert.equal(recommendedSplitMaxPanes(780), 1);
    assert.equal(recommendedSplitMaxPanes(1024), 2);
    assert.equal(recommendedSplitMaxPanes(1440), 3);
    assert.equal(recommendedSplitMaxPanes(1920), 4);
    assert.equal(resolveEffectiveSplitCap(0, 1440), 3);
    assert.equal(resolveEffectiveSplitCap(5, 1024), 5);
    assert.equal(resolveEffectiveSplitCap(99, 1440), 6);

    assert.equal(recommendedMultiWindowCap(1366, false), 2);
    assert.equal(recommendedMultiWindowCap(1920, false), 3);
    assert.equal(recommendedMultiWindowCap(2560, false), 4);
    assert.equal(recommendedMultiWindowCap(1280, true), 4);
    assert.equal(resolveEffectiveWindowCap(0, 1920, false), 3);
    assert.equal(resolveEffectiveWindowCap(6, 1280, false), 6);
    assert.equal(resolveEffectiveWindowCap(99, 1280, false), 6);

    const prefCustom = normalizeAppSettings({
      preferences: {
        assetStoragePolicy: 'ask',
        assetThresholdMb: 9999,
        authPromptPolicy: '7d',
        appearance: 'dark',
        canvasGrid: true,
      },
    }).preferences;
    assert.equal(prefCustom.assetStoragePolicy, 'ask');
    assert.equal(prefCustom.assetThresholdMb, 2048);
    assert.equal(prefCustom.authPromptPolicy, '7d');
    assert.equal(prefCustom.appearance, 'dark');
    assert.equal(prefCustom.canvasGrid, true);

    const prefAssetFallback = normalizeAppSettings({
      preferences: {
        assetStoragePolicy: 'bogus',
        assetThresholdMb: -5,
      },
    }).preferences;
    assert.equal(prefAssetFallback.assetStoragePolicy, 'threshold');
    assert.equal(prefAssetFallback.assetThresholdMb, 1);

    const prefNorm = normalizeAppSettings({
      preferences: {
        autoSave: false,
        defaultView: 'fishbone',
        defaultConnector: 'orthogonal',
        defaultTheme: 'ocean',
      },
    });
    assert.deepEqual(prefNorm.preferences, {
      autoSave: false,
      defaultView: 'fishbone',
      defaultConnector: 'orthogonal',
      defaultTheme: 'ocean',
      assetStoragePolicy: 'threshold',
      assetThresholdMb: 50,
      authPromptPolicy: 'ondemand',
      appearance: 'light',
      canvasGrid: false,
      splitMaxPanes: 0,
      multiWindowMaxCount: 0,
    });

    const prefFallback = normalizeAppSettings({
      preferences: {
        autoSave: 'yes',
        defaultView: 'invalid',
        defaultConnector: 'invalid',
        defaultTheme: 'invalid',
      },
    });
    assert.deepEqual(prefFallback.preferences, prefDef);

    const s = createStore();
    s.setViewDefaults({ view: 'horizontal', connector: 'orthogonal', theme: 'forest' });
    s.reset();
    assert.equal(s.viewState.view, 'horizontal');
    assert.equal(s.viewState.connector, 'orthogonal');
    assert.equal(s.viewState.theme, 'forest');
    assert.equal(s.setView('fishbone'), true);
    assert.equal(s.viewState.view, 'fishbone');
  });

  it('Windows 保留文件名、快捷键失效别名释放、非法大纲深度与 final-sigma 搜索摘要边界', () => {
    const reservedRe = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
    assert.ok(!reservedRe.test(safeFileName('CON')));
    assert.ok(!reservedRe.test(safeFileName('CON.txt')));
    assert.ok(!reservedRe.test(safeMdName('CON.txt')));
    assert.equal(safeMdName('CON'), '_CON');

    const bindings = { ...defaultShortcutBindings(), 'edit.redo': 'Ctrl+Shift+R' };
    assert.equal(validateShortcutBinding('canvas.focus', 'Ctrl+Shift+Z', bindings).ok, true);

    // 非有限 depth 应归一化或原子回滚，不得抛 RangeError 且不得残留半截节点
    const s = createStore();
    const beforeCount = Object.keys(s.content.nodes).length;
    let thrown: unknown = null;
    try {
      applyParsedOutlineToStore(s, null, [
        { depth: 0, title: '第一行' },
        { depth: Number.NaN, title: '坏行' },
      ]);
    } catch (err) {
      thrown = err;
    }
    if (thrown !== null) {
      assert.ok(!(thrown instanceof RangeError));
      assert.equal(Object.keys(s.content.nodes).length, beforeCount);
    }

    // 搜索摘要与整串小写命中一致（Greek final sigma）
    const text = 'A'.repeat(80) + ' ΟΣ';
    const words = keywords('ος');
    assert.deepEqual(words, ['ος']);
    assert.ok(text.toLowerCase().includes('ος'));
    const snippet = excerpt(text, words);
    assert.ok(snippet.toLowerCase().includes('ος'));

    // 全局自由画板选择与容器查询基础行为
    const g = s.addGlobalUnfiled({ x: 10, y: 10 })!;
    s.select(g);
    assert.equal(s.containerList(GLOBAL_UNFILED_ID)?.includes(g), true);
  });

  it('静态契约与防漂移清单：CSS/打印接线、settings.example、版本号与 TESTING/run-all 元信息同步', () => {
    const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
    const readRepo = (rel: string): string => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

    // 1. UI-CSS 接线契约
    const appCss = readRepo('src/styles/app.css');
    const dialogTs = readRepo('src/ui/shell/dialog.ts');
    if (appCss.includes('.dialog-box')) {
      assert.ok(dialogTs.includes('dialog-box'), 'app.css 存在 .dialog-box 死规则');
    }
    const mergeTs = readRepo('src/ui/features/drafts/draft-merge-modal.ts');
    const openIdx = mergeTs.indexOf("title: '本地项目与草稿不一致'");
    assert.ok(openIdx >= 0);
    const snippet = mergeTs.slice(Math.max(0, openIdx - 400), openIdx + 600);
    if (appCss.includes('.dialog-merge')) {
      assert.ok(snippet.includes('dialog-merge'), '合并弹窗未挂载 .dialog-merge 类');
    }
    const printCss = readRepo('src/styles/print.css');
    const mediaIdx = printCss.indexOf('@media print');
    assert.ok(mediaIdx >= 0);
    const printSection = printCss.slice(mediaIdx);
    for (const sel of ['.mobile-dock', '.workspace-banner', '.help-overlay', '.search-overlay']) {
      assert.ok(printSection.includes(sel), `@media print 缺少隐藏选择器 ${sel}`);
    }

    // 2. settings.example.json 与 defaultAppSettings() 严格一致
    const exampleSettings = JSON.parse(readRepo('settings.example.json')) as unknown;
    assert.deepEqual(exampleSettings, defaultAppSettings(), 'settings.example.json 与 defaultAppSettings() 漂移');

    // 3. package.json 与 package-lock.json 版本号一致 & 快捷键定义完整
    const pkg = JSON.parse(readRepo('package.json')) as { version: string };
    const lock = JSON.parse(readRepo('package-lock.json')) as {
      version?: string;
      packages?: Record<string, { version?: string }>;
    };
    assert.equal(lock.version, pkg.version, 'package-lock.json 顶层 version 与 package.json 不一致');
    assert.equal(lock.packages?.['']?.version, pkg.version, 'package-lock.json packages[""].version 与 package.json 不一致');
    const defBindings = defaultShortcutBindings();
    for (const action of SHORTCUT_ACTIONS) {
      assert.equal(defBindings[action.id], action.defaultKey);
    }

    // 4. tests/unit/*.test.ts 文件集 === tests/run-all.ts unit 套件注册并集
    const unitFilesOnDisk = fs
      .readdirSync(path.join(repoRoot, 'tests/unit'))
      .filter((f) => f.endsWith('.test.ts'))
      .map((f) => `tests/unit/${f}`)
      .sort();
    const runAllSrc = readRepo('tests/run-all.ts');
    const unitFilesInRunAll = [...runAllSrc.matchAll(/'(tests\/unit\/[^']+\.test\.ts)'/g)]
      .map((m) => m[1]!)
      .sort();
    assert.deepEqual(unitFilesOnDisk, unitFilesInRunAll, 'tests/unit 文件集与 run-all.ts 注册列表不一致');

    // 5. TESTING.md 套件数与 E2E --section 节名和实际源码 suite.section(...) 一致
    const suiteIds = [...runAllSrc.matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]!);
    const testingMd = readRepo('tests/TESTING.md');
    assert.ok(
      testingMd.includes(`全部 ${suiteIds.length} 个测试套件一览表`),
      `TESTING.md 标题套件数应为 ${suiteIds.length}`,
    );

    const e2eSections = new Map<string, Set<string>>();
    const suiteFileMatches = [
      ...runAllSrc.matchAll(/id:\s*'([^']+)'[\s\S]*?files:\s*\[\s*'([^']+)'/g),
    ];
    for (const [, id, relFile] of suiteFileMatches) {
      if (!id || !relFile || !relFile.startsWith('tests/e2e/')) continue;
      const src = readRepo(relFile);
      const secs = new Set([...src.matchAll(/suite\.section\(\s*'([^']+)'/g)].map((m) => m[1]!));
      e2eSections.set(id, secs);
    }
    for (const [, suiteId, secList] of testingMd.matchAll(/`(e2e-[a-z-]+|stress)\s+--section=([a-z0-9,-]+)`/g)) {
      const valid = e2eSections.get(suiteId!);
      assert.ok(valid, `TESTING.md 引用了未知套件 ${suiteId}`);
      for (const sec of secList!.split(',').map((s) => s.trim()).filter(Boolean)) {
        assert.ok(valid!.has(sec), `TESTING.md 引用了 ${suiteId} 中不存在的节 --section=${sec}`);
      }
    }
  });
});
