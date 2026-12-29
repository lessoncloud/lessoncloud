export interface TeachingTeam {
  owner: string;
  name: string;
  revision: number;
  members: Record<string, string>;
  drafts: { title: string; notes: string; author: string }[];
}

export interface TeamList {
  ready: boolean;
  canHost: boolean;
  teams: TeachingTeam[];
}
