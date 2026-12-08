export type UserRole = 'admin' | 'hr_manager' | 'recruiter' | 'interviewer';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  company_id?: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export type JobStatus = 'draft' | 'pending_approval' | 'published' | 'closed';
export type JobType = 'full_time' | 'part_time' | 'contract' | 'internship';

export interface Job {
  id: string;
  title: string;
  department?: string;
  location: string;
  type: JobType;
  status: JobStatus;
  description: string;
  requirements: string[];
  preferred_skills: string[];
  min_experience_years: number;
  salary_range?: string;
  level?: string;
  responsibilities?: string[];
  slug?: string;
  ad_short?: string;
  interview_target?: number;
  review_after_days?: number;
  apply_deadline?: string | null;
  published_at?: string | null;
  rounds?: JobRound[];
  created_at: string;
  updated_at: string;
  applications_count?: number;
}

export interface JobRound {
  id?: string;
  order?: number;
  name: string;
  interviewer_id?: string | null;
  interviewer_name?: string | null;
  interviewer_email?: string | null;
  duration_minutes: number;
}

export interface TeamMember {
  id: string;
  full_name: string;
  email: string;
  title?: string | null;
}

export interface CompanyProfile {
  name: string;
  tagline?: string | null;
  logo_url?: string | null;
  about?: string | null;
  culture?: string | null;
  benefits: string[];
  salary_bands: Record<string, string>;
  location_policy?: string | null;
  tech_stack: string[];
  default_rounds: { name: string; duration_minutes: number }[];
}

export interface Candidate {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  location?: string;
  current_title?: string;
  experience_years: number;
  skills: string[];
  linkedin_url?: string;
  github_url?: string;
  notes?: string;
  created_at: string;
}

export type ApplicationStage = 'applied' | 'screened' | 'shortlisted' | 'interview_scheduled' | 'offer_extended' | 'hired' | 'rejected';

export interface Application {
  id: string;
  job_id: string;
  candidate_id: string;
  stage: ApplicationStage;
  match_score?: number;
  created_at: string;
  candidate?: Candidate;
  job?: Job;
}

export interface ScreeningReport {
  id: string;
  resume_id: string;
  job_id: string;
  overall_score: number;
  skills_score: number;
  experience_score: number;
  education_score: number;
  matching_skills: string[];
  missing_skills: string[];
  strengths: string[];
  weaknesses: string[];
  explanation: string;
  created_at: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'failed';
export type ApprovalActionType =
  | 'publish_job' | 'send_email' | 'schedule_interview' | 'cancel_interview' | 'stage_change'
  | 'revise_job_ad' | 'close_job' | 'agent_action';

export interface ApprovalRequest {
  id: string;
  action_type: ApprovalActionType;
  status: ApprovalStatus;
  requester_id?: string;
  reviewer_id?: string;
  title: string;
  description: string;
  payload: Record<string, any>;
  result_log?: Record<string, any>;
  human_result?: string;
  execution_status?: string;
  rejection_reason?: string;
  agent_run_id?: string;
  tool_name?: string;
  job_id?: string;
  created_at: string;
  updated_at: string;
}

export type AgentRunStatus = 'running' | 'waiting_approval' | 'completed' | 'failed';
export type AgentStepKind = 'thought' | 'tool' | 'waiting' | 'approved' | 'declined' | 'done' | 'error';

export interface AgentStep {
  index: number;
  kind: AgentStepKind;
  text: string;
  tool_name?: string;
  tool_input?: Record<string, any>;
  tool_output?: Record<string, any>;
  duration_ms?: number;
  created_at: string;
}

export interface AgentRun {
  id: string;
  agent: string;
  agent_label: string;
  trigger: string;
  goal: string;
  status: AgentRunStatus;
  mode: 'llm' | 'rules';
  job_id?: string;
  summary?: string;
  error?: string;
  created_at: string;
  finished_at?: string;
  step_count: number;
  waiting_approval_id?: string;
  last_step?: string;
  steps?: AgentStep[];
}

export interface AgentStatus {
  ai_mode: 'llm' | 'rules';
  ai_provider?: string;
  ai_model?: string;
  ai_message: string;
  email_mode: 'smtp' | 'preview';
  email_message: string;
}

export interface Interview {
  id: string;
  application_id: string;
  interviewer_id?: string;
  title: string;
  scheduled_start: string;
  scheduled_end: string;
  meeting_link?: string;
  status: 'scheduled' | 'completed' | 'cancelled' | 'rescheduled';
  notes?: string;
  created_at: string;
}

export type ResponseType = 'text' | 'jobs' | 'candidates' | 'interviews' | 'approval';

export interface ChatMessage {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  message?: string;
  response_type?: ResponseType;
  agent_name?: string;
  structured_data?: Record<string, any>;
  approval_required?: boolean;
  approval_id?: string;
  action_required?: {
    approval_id: string;
    title: string;
    description: string;
    status: string;
  };
  metadata?: Record<string, any>;
  created_at?: string;
}
