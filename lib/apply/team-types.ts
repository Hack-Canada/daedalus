export type SharedProfile = {
  name: string;
  school: string;
  country: string;
  levelOfStudy: string;
  hackathonsAttended: string;
  linkedin: string;
  github: string;
  xUrl: string;
  personalWebsite: string;
};

export type ApplicantShare = {
  ready: boolean;
  profile: SharedProfile;
};

export type PublicContact = {
  firstName: string;
  isOwner: boolean;
  linkedin: string;
  github: string;
  personalWebsite: string;
};

export type PublicTeamCard = {
  id: string;
  name: string;
  lookingFor: string;
  memberCount: number;
  spotsLeft: number;
  memberFirstNames: string[];
  mine: boolean;
  requestStatus: "pending" | null;
  requestId: string | null;
  cooldownUntil: string | null;
  // At least half the members are accepted.
  mostlyAccepted: boolean;
  // Not there yet, but pending applications could still get them over half.
  awaitingGrade: boolean;
};

export type InvitePreview = {
  name: string;
  lookingFor: string;
  memberCount: number;
  spotsLeft: number;
  memberFirstNames: string[];
  contacts: PublicContact[] | null;
  mine: boolean;
  requestStatus: "pending" | null;
  requestId: string | null;
  cooldownUntil: string | null;
};

export type PublicTeamDetail = {
  id: string;
  name: string;
  lookingFor: string;
  memberCount: number;
  spotsLeft: number;
  contacts: PublicContact[];
  mine: boolean;
  requestStatus: "pending" | null;
  requestId: string | null;
  cooldownUntil: string | null;
};

export type MyRequestView = {
  id: string;
  teamName: string;
  status: "pending" | "declined";
  createdAt: string;
};

export type RequestCardView = {
  id: string;
  message: string;
  via: "public" | "link";
  createdAt: string;
  profile: SharedProfile;
};

export type TeamMemberView = {
  firstName: string;
  marsAnswer: string;
  isOwner: boolean;
  isMe: boolean;
  userId?: string;
  // Set only when the viewer is accepted, so other members never receive it.
  status?: ApplicationStatus;
};

export type MyTeamView = {
  name: string;
  isPublic: boolean;
  lookingFor: string;
  answersLocked: boolean;
  essay: string;
  essayUpdatedAt: string | null;
  essayUpdatedByName: string | null;
  invitePath: string;
  isOwner: boolean;
  members: TeamMemberView[];
  requests: RequestCardView[];
  pendingCount: number;
};
