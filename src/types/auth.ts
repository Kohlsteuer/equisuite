export type EmailActionMode = 'resetPassword' | 'recoverEmail' | 'verifyEmail' | null;

export interface EmailActionState {
  status: 'loading' | 'success' | 'error';
  mode: EmailActionMode;
  message: string;
}
