export interface ObeOutcomeItem {
  id: string;
  code: string;
  title?: string;
  description: string;
  programCode?: string;
}

export interface ObeMappingLink {
  sourceId: string;
  targetId: string;
  strength?: 'I' | 'R' | 'D' | string;
}
