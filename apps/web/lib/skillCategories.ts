// Display names [VN, EN] of the skill catalog's categories (user-service skills.category), in display order.
export const CATEGORY_LABELS: Record<string, [string, string]> = {
  frontend: ['Frontend', 'Frontend'],
  backend: ['Backend', 'Backend'],
  blockchain: ['Blockchain & Web3', 'Blockchain & Web3'],
  design: ['Thiết kế', 'Design'],
  mobile: ['Di động', 'Mobile'],
  'data-ai': ['Dữ liệu & AI', 'Data & AI'],
  content: ['Nội dung', 'Content'],
  other: ['Khác', 'Other'],
};

/** Where a proposed skill goes when no category fits (user-service entity.SkillCategoryOther); an admin can move it. */
export const OTHER_CATEGORY = 'other';
