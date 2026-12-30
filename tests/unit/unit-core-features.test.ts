import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../src/core/store/store.ts';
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
  serializeAppSettings,
} from '../../src/core/settings/settings.ts';

describe('unit-core (part 2): 搜索、粘贴五级分流、27 项快捷键与设置校验 (R-03.5, R-07.4, R-13.1~13.3)', () => {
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

  it('shortcuts：28 项命令、别名兼容、保留键黑名单、风险提示与冲突检测', () => {
    assert.equal(SHORTCUT_ACTIONS.length, 28);
    const bindings = defaultShortcutBindings();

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
    });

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
});
