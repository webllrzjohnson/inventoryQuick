import { create } from "zustand";

import type { Role } from "@inventory/shared";

import { kvGet, kvSet } from "@/lib/db";
import { supabase } from "@/lib/supabase";

interface WorkspaceState {
  loaded: boolean;
  orgId: string | null;
  orgName: string | null;
  role: Role | null;
}

export const useWorkspace = create<WorkspaceState>(() => ({
  loaded: false,
  orgId: null,
  orgName: null,
  role: null,
}));

const KV_KEY = "active_workspace";

/**
 * Resolve the active workspace: ask the server when online, fall back to
 * the locally cached value so a cold start in a basement still works.
 */
export async function loadWorkspace(): Promise<void> {
  const cached = await kvGet(KV_KEY);
  if (cached) {
    const parsed = JSON.parse(cached) as {
      orgId: string;
      orgName: string;
      role: Role;
    };
    useWorkspace.setState({ ...parsed, loaded: true });
  }

  const { data, error } = await supabase
    .from("organization_members")
    .select("org_id, role, organizations(name)")
    .limit(1)
    .maybeSingle();

  if (error) {
    // Offline or transient failure: keep whatever the cache said.
    useWorkspace.setState((s) => ({ ...s, loaded: true }));
    return;
  }

  if (!data) {
    useWorkspace.setState({
      loaded: true,
      orgId: null,
      orgName: null,
      role: null,
    });
    return;
  }

  const orgName =
    (data.organizations as unknown as { name: string } | null)?.name ??
    "Workspace";
  const next = {
    orgId: data.org_id as string,
    orgName,
    role: data.role as Role,
  };
  await kvSet(KV_KEY, JSON.stringify(next));
  useWorkspace.setState({ ...next, loaded: true });
}

export async function createWorkspace(name: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_organization", {
    org_name: name,
  });
  if (error) throw new Error(error.message);
  const orgId = data as string;
  await loadWorkspace();
  return orgId;
}
