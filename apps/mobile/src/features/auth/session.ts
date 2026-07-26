import type { Session } from "@supabase/supabase-js";
import { create } from "zustand";

import { clearLocalData } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { useWorkspace } from "@/features/workspace/workspace";

interface SessionState {
  session: Session | null;
  initialized: boolean;
}

export const useSession = create<SessionState>(() => ({
  session: null,
  initialized: false,
}));

let started = false;

export function initAuth(): void {
  if (started) return;
  started = true;

  void supabase.auth.getSession().then(({ data }) => {
    useSession.setState({ session: data.session, initialized: true });
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    useSession.setState({ session, initialized: true });
  });
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
  await clearLocalData();
  useWorkspace.setState({
    loaded: true,
    orgId: null,
    orgName: null,
    role: null,
  });
}
