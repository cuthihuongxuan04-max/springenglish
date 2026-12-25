export type Role = "teacher" | "assistant" | "student";

// Web có hai khu; trợ giảng dùng chung khu giáo viên
export type Area = "teacher" | "student";

export const roleLabels: Record<Role, string> = {
  teacher: "Giáo viên",
  assistant: "Trợ giảng",
  student: "Học sinh",
};

export function toRole(value: unknown): Role {
  return value === "teacher" || value === "assistant" ? value : "student";
}

export function areaOf(role: Role): Area {
  return role === "student" ? "student" : "teacher";
}
