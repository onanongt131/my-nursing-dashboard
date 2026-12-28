"use client";

import React from "react";
import WpQaModal from "@/components/WpQaModal";
import WpSpecialAuditModal from "@/components/WpSpecialAuditModal";
import type { WpFormType } from "@/lib/wpSpecialCriteria";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  departmentId: string | number;
  departmentName?: string;
  supabase: any;
  onSuccess?: () => void;
  wpFormType?: WpFormType | "ipd";
};

export { resolveWpFormType } from "@/lib/wpFormType";
import { resolveWpFormType } from "@/lib/wpFormType";

export default function UnitWpQaModal({
  isOpen, onClose, departmentId, departmentName,
  supabase, onSuccess, wpFormType
}: Props) {
  if (!isOpen) return null;
  const type = wpFormType ?? resolveWpFormType(departmentName ?? "");

  if (type !== "ipd") {
    // Specific forms use server-side POST /api/wp-special.
    return (
      <WpSpecialAuditModal
        isOpen={isOpen}
        onClose={onClose}
        formType={type}
        departmentName={departmentName}
        departmentId={departmentId}
        onSuccess={onSuccess}
      />
    );
  }

  return (
    <WpQaModal
      isOpen={isOpen}
      onClose={onClose}
      departmentId={String(departmentId)}
      departmentName={departmentName ?? ""}
      supabase={supabase}
      onSuccess={onSuccess ?? (() => {})}
    />
  );
}
