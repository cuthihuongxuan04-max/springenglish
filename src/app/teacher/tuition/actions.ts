"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/single-field-form";
import { requireArea } from "@/lib/auth";
import { formatMonth, isMonth } from "@/lib/dates";
import type { ParentContact } from "@/lib/parents";

const MAX_PRICE = 10_000_000;

export async function setClassFee(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const month = formData.get("month");
  const rawPrice = String(formData.get("price") ?? "").trim();
  const price = Number(rawPrice);

  if (!isMonth(month)) {
    return { error: "Tháng không đúng." };
  }
  if (!rawPrice || !Number.isInteger(price) || price < 0 || price > MAX_PRICE) {
    return { error: "Giá mỗi buổi phải là số từ 0 đến 10.000.000." };
  }

  const { error } = await supabase.rpc("set_class_fee", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_month: `${month}-01`,
    p_price: price,
  });
  if (error) {
    return { error: "Không lưu được giá, vui lòng thử lại." };
  }

  revalidatePath("/teacher/tuition");
  return { success: `Đã lưu giá, áp dụng từ tháng ${formatMonth(month)}.` };
}

export async function recordPayment(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const month = formData.get("month");
  if (!isMonth(month)) {
    return { error: "Tháng không đúng." };
  }

  const { error } = await supabase.rpc("record_payment", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_student_id: String(formData.get("studentId") ?? ""),
    p_month: `${month}-01`,
    p_amount: Number(formData.get("amount")),
  });
  if (error) {
    return { error: "Không lưu được, vui lòng thử lại." };
  }

  revalidatePath("/teacher/tuition");
  return {};
}

export async function removePayment(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const month = formData.get("month");
  if (!isMonth(month)) {
    return { error: "Tháng không đúng." };
  }

  const { error } = await supabase.rpc("remove_payment", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_student_id: String(formData.get("studentId") ?? ""),
    p_month: `${month}-01`,
  });
  if (error) {
    return { error: "Không bỏ đánh dấu được, vui lòng thử lại." };
  }

  revalidatePath("/teacher/tuition");
  return {};
}

export async function setBilling(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("set_class_billing", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_billing: String(formData.get("billing") ?? ""),
  });
  if (error) {
    return { error: "Không đổi được cách thu, vui lòng thử lại." };
  }
  revalidatePath("/teacher/tuition");
  return { success: "Đã lưu cách thu." };
}

export async function saveParentContacts(
  classId: string,
  contacts: ParentContact[]
): Promise<{ error?: string }> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("save_parent_contacts", {
    p_class_id: classId,
    p_contacts: contacts,
  });
  if (error) {
    return { error: "Không lưu được danh sách, vui lòng thử lại." };
  }
  revalidatePath("/teacher/tuition");
  return {};
}

export async function saveNotice(formData: FormData): Promise<FormState> {
  const { supabase } = await requireArea("teacher");
  const { error } = await supabase.rpc("save_tuition_notice", {
    p_class_id: String(formData.get("classId") ?? ""),
    p_student_id: String(formData.get("studentId") ?? ""),
    p_period: Number(formData.get("period")),
    p_amount: Number(formData.get("amount")),
    p_sent: formData.get("sent") === "true",
    p_paid: formData.get("paid") === "true",
  });
  if (error) {
    return { error: "Không lưu được, vui lòng thử lại." };
  }
  revalidatePath("/teacher/tuition");
  return {};
}
