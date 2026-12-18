export const siteConfig = {
  /** 站点主标题（左上角品牌标识） */
  brand: 'KŌBŌ',
  /** 中文副标 / 刊头名 */
  brandSub: '光影志',
  /** 页面完整标题 */
  title: 'KŌBŌ · 光影志 — Personal Photography Archive',
  /** 摄影师署名 */
  photographer: 'Lin Shen',
  /** 简短宣言（展示在顶部展览导语区） */
  statement:
    '以时间为轴，记录身边的人、途经的风景，以及那些值得被记住的片刻。',
  statementEn:
    'A chronological journal of the people beside me, the landscapes encountered, and the moments that stay.',
  /** 关于页详细自述 */
  bio: [
    '这是一座缓慢生长的个人影像档案馆。照片按拍摄时间自然沉淀，不追逐算法与即时反馈，只在留白与克制的排版里重新凝视经过的时光。',
    '所有作品均直接读取原始文件的 EXIF 光学信息与影调直方图，记录每一次快门背后焦段、光圈与光线的微妙关系。',
  ],
  /** 社交与联系方式（留空则自动隐藏） */
  links: {
    email: 'hello@example.com',
    instagram: 'https://instagram.com/nl_martian',
    github: 'https://github.com/NLMartian',
  },
  /** 页脚版权 */
  copyright: '© 2024–2026 KŌBŌ Archive. All photographs reserved.',
} as const;
