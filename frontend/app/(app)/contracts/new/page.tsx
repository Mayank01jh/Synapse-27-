"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import useSWR from "swr";
import { ContractForm } from "@/components/contract-form";
import { ErrorState, Notice, PageHeader, Spinner } from "@/components/ui";
import { post } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";
import type { Connection, Contract } from "@/lib/types";

function NewContract() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const connectionId = params.get("connection");
  const { data: c, error } = useSWR<Connection>(connectionId ? `/connections/${connectionId}` : null);

  if (!connectionId) return <ErrorState message="Open a conversation and choose Draft a contract." retry={() => router.push("/messages")} />;
  if (error) return <ErrorState message="That conversation is not available." />;
  if (!c || !user) return <Spinner />;
  const organizerId = user.role === "organizer" ? user.id : c.other.user_id;

  return (
    <>
      <PageHeader title={`Contract with ${c.other.brand_name || c.other.name}`} subtitle="The other side reviews these terms, can ask for changes, and both of you sign electronically once agreed." />
      {user.verification_status !== "verified" && <div className="mb-5"><Notice tone="warn" title="You are not verified yet">You can draft, but signing needs verification of both sides.</Notice></div>}
      <ContractForm
        connectionId={connectionId}
        organizerId={organizerId}
        submitLabel="Send for review"
        onSubmit={async (body) => {
          const created = await post<Contract>("/contracts", { ...body, connection_id: connectionId });
          toast.ok("Contract sent for review");
          router.push(`/contracts/${created.id}`);
        }}
      />
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<Spinner />}><NewContract /></Suspense>;
}
