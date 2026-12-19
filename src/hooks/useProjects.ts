/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// React binding over the IndexedDB projects store: anonymous guest identity,
// one-time legacy history migration, and the owner's project list.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildProject,
  createProject as createProjectRow,
  deleteProject as deleteProjectRow,
  getOrCreateGuestIdentity,
  getProject,
  isProjectsDbAvailable,
  listProjects,
  migrateLegacyHistory,
  renameProject as renameProjectRow,
  type ProjectRecord,
  type ProjectSummary,
} from '../lib/projectsDb.ts';

export interface ProjectsController {
  ready: boolean;
  available: boolean;
  ownerId: string | null;
  projects: ProjectSummary[];
  refresh: () => Promise<void>;
  openProject: (id: string) => Promise<ProjectRecord | null>;
  createProject: (entry: Parameters<typeof buildProject>[0]) => Promise<ProjectRecord | null>;
  removeProject: (id: string) => Promise<void>;
  renameProject: (id: string, name: string) => Promise<void>;
}

export function useProjects(): ProjectsController {
  const [available] = useState(() => isProjectsDbAvailable());
  const [ready, setReady] = useState(false);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const ownerRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    const owner = ownerRef.current;
    if (!owner) return;
    try {
      const rows = await listProjects(owner);
      if (mountedRef.current) setProjects(rows);
    } catch {
      // Storage blocked: keep the current list.
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!available) {
      setReady(true);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const guest = await getOrCreateGuestIdentity();
        if (cancelled) return;
        ownerRef.current = guest.ownerId;
        setOwnerId(guest.ownerId);
        await migrateLegacyHistory(guest.ownerId);
        const rows = await listProjects(guest.ownerId);
        if (cancelled) return;
        setProjects(rows);
      } catch {
        // IndexedDB blocked (private mode): the app still works, nothing persists.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [available]);

  const openProject = useCallback(async (id: string) => {
    try {
      return await getProject(id);
    } catch {
      return null;
    }
  }, []);

  const createProject = useCallback(
    async (entry: Parameters<typeof buildProject>[0]) => {
      try {
        const project = buildProject({ ...entry, ownerId: ownerRef.current ?? entry.ownerId });
        await createProjectRow(project);
        await refresh();
        return project;
      } catch {
        return null;
      }
    },
    [refresh],
  );

  const removeProject = useCallback(
    async (id: string) => {
      try {
        await deleteProjectRow(id);
        await refresh();
      } catch {
        // Ignore storage errors.
      }
    },
    [refresh],
  );

  const renameProject = useCallback(
    async (id: string, name: string) => {
      try {
        await renameProjectRow(id, name);
        await refresh();
      } catch {
        // Ignore storage errors.
      }
    },
    [refresh],
  );

  return useMemo(
    () => ({
      ready,
      available,
      ownerId,
      projects,
      refresh,
      openProject,
      createProject,
      removeProject,
      renameProject,
    }),
    [available, createProject, openProject, ownerId, projects, ready, refresh, removeProject, renameProject],
  );
}
