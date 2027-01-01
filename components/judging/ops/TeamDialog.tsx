"use client";

import { useState } from "react";

import type { useAct } from "@/lib/judging/client/snapshot";
import type { OpsView } from "@/lib/judging/snapshots/ops";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { Field, NoteDialog, ProjectLinks } from "../bits";
import { useProject } from "../ProjectPanel";

type Team = OpsView["teams"][number];

/** What an organizer can change about a team, wherever its demos are. */
export function TeamDialog({ team, actions, onClose }: { team: Team | null; actions: ReturnType<typeof useAct>; onClose: () => void }) {
  return (
    <Dialog open={!!team} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>{team ? <TeamForm key={team.projectId} team={team} actions={actions} onClose={onClose} /> : null}</DialogContent>
    </Dialog>
  );
}

function TeamForm({ team, actions: { act, busy }, onClose }: { team: Team; actions: ReturnType<typeof useAct>; onClose: () => void }) {
  const { data } = useProject(team.projectId);
  const [minutes, setMinutes] = useState(String(team.extraTravelSeconds / 60));
  const [label, setLabel] = useState(team.publicLabel ?? "");
  const [leaving, setLeaving] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const sent = await act(
          "project.settings",
          { projectId: team.projectId, extraTravelSeconds: Math.round(Number(minutes) * 60), publicLabel: label.trim() || null },
          { done: "Team saved" },
        );
        if (sent.ok) onClose();
      }}
    >
      <DialogTitle className="pr-8 text-xl text-textPrimary">
        {team.number} {team.name}
      </DialogTitle>
      <DialogDescription>{data ? data.members.join(", ") : "Loading members"}</DialogDescription>
      {data ? <ProjectLinks project={data} /> : null}
      <Field label="Extra minutes to move between demos" hint="Counts for new and moved demos. Booked ones stay put">
        {(props) => <Input {...props} required type="number" min={0} max={30} step={0.5} className="h-11" value={minutes} onChange={(e) => setMinutes(e.target.value)} />}
      </Field>
      <Field label="Name on room screens" hint="Leave empty to use the project name">
        {(props) => <Input {...props} maxLength={80} className="h-11" value={label} onChange={(e) => setLabel(e.target.value)} />}
      </Field>
      <Button type="submit" className="h-12 text-base" loading={busy === "project.settings"}>
        Save team
      </Button>
      <Button type="button" variant="outline" className="h-11 text-error" onClick={() => setLeaving(true)}>
        Withdraw from judging
      </Button>
      <NoteDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={`Withdraw ${team.name}?`}
        description="Their remaining demos are cancelled. This can't be undone."
        action="Withdraw team"
        danger
        onSubmit={async (reason) => {
          const sent = await act("project.withdraw", { projectId: team.projectId, reason }, { done: "Team withdrawn" });
          if (sent.ok) onClose();
          return sent.ok;
        }}
      />
    </form>
  );
}
