import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AtSign, Building2, Mail, User } from "lucide-react";
import { useForm } from "react-hook-form";

import {
  accountCreateSchema,
  type AccountCreateInput,
} from "@optimax-starter/api";
import { FormDialog } from "@/components/ui/FormDialog";
import {
  FieldCharCount,
  FieldHint,
  FieldLabelRow,
  FieldLayout,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormSection,
} from "@/components/ui/form";
import { ClearableInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { request, type Account, type AccountInviteLink } from "@/console-client";
import { useAccount } from "@/features/auth/session";

export type CreatedAccount = Account & Partial<AccountInviteLink>;

type CredentialMode = "password" | "invite";

export function CreateAccountDialog({
  close,
  trigger,
  ssoOnlyMode: ssoOnlyProp,
}: {
  close: (created?: CreatedAccount) => void;
  trigger: HTMLButtonElement | null;
  ssoOnlyMode?: boolean;
}) {
  const me = useAccount();
  const isSuperAdmin = me.data?.role === "super_admin";
  const ssoOnlyMode = ssoOnlyProp ?? Boolean(me.data?.passwordLoginDisabled);
  const form = useForm<AccountCreateInput>({
    resolver: zodResolver(accountCreateSchema),
    defaultValues: {
      name: "",
      username: "",
      password: "",
      role: "member",
      email: "",
      company: "",
      inviteOnly: false,
      ssoOnly: ssoOnlyMode,
    },
  });
  useEffect(() => {
    form.setValue("ssoOnly", ssoOnlyMode);
    if (ssoOnlyMode) form.clearErrors("password");
  }, [ssoOnlyMode, form]);
  const { isDirty } = form.formState;
  const [confirming, setConfirming] = useState(false);
  const [mode, setMode] = useState<CredentialMode>("password");
  const nameValue = form.watch("name");

  const keepEditing = () => {
    setConfirming(false);
    form.setFocus("name");
  };

  const cache = useQueryClient();
  const add = useMutation({
    mutationFn: (values: AccountCreateInput) =>
      request<CreatedAccount>(
        "/accounts",
        "POST",
        ssoOnlyMode
          ? { ...values, password: undefined, inviteOnly: undefined, ssoOnly: true }
          : mode === "invite"
            ? { ...values, password: undefined, inviteOnly: true, ssoOnly: undefined }
            : { ...values, inviteOnly: undefined, ssoOnly: undefined },
      ),
    onSuccess: async (created) => {
      await cache.invalidateQueries({ queryKey: ["accounts"] });
      close(created);
    },
    onError: (error) =>
      form.setError(
        error.message === "账户名已存在" ? "username" : "root",
        { message: error.message },
        { shouldFocus: true },
      ),
  });

  const submit = form.handleSubmit((values) => add.mutate(values));

  return (
    <FormDialog
      open
      title="新增账户"
      size="md"
      submitText="创建账户"
      loading={add.isPending}
      formId="create-account"
      footerStart={
        ssoOnlyMode
          ? "带 * 项为必填，创建后通过企业单点登录接入，无需设置密码"
          : mode === "invite"
            ? "带 * 项为必填，账户在激活前保持停用"
            : "带 * 项为必填，初始密码至少 10 位"
      }
      unsaved={
        confirming
          ? {
              onKeepEditing: keepEditing,
              onDiscard: () => close(),
            }
          : null
      }
      onCloseAutoFocus={(e) => {
        if (trigger?.isConnected) {
          e.preventDefault();
          trigger.focus();
        }
      }}
      onOpenChange={(open) => {
        if (open || add.isPending) return;
        if (confirming) keepEditing();
        else if (isDirty) setConfirming(true);
        else close();
      }}
    >
      <Form {...form}>
        <form
          noValidate
          id="create-account"
          onSubmit={submit}
          className="flex flex-col gap-5"
        >
          <FormSection title="身份与组织">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FieldLabelRow>
                    <FormLabel required>姓名</FormLabel>
                    <FieldCharCount current={nameValue.length} max={80} />
                  </FieldLabelRow>
                  <FormControl>
                    <ClearableInput
                      {...field}
                      autoFocus
                      autoComplete="off"
                      maxLength={80}
                      placeholder="例如：张敏"
                      startIcon={<User />}
                      onClear={() => form.setValue("name", "", { shouldDirty: true })}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>账户名</FormLabel>
                  <FormControl>
                    <ClearableInput
                      {...field}
                      autoComplete="off"
                      maxLength={64}
                      placeholder="登录标识，创建后不可修改"
                      startIcon={<AtSign />}
                      onClear={() => form.setValue("username", "", { shouldDirty: true })}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel optional>邮箱</FormLabel>
                  <FormControl>
                    <ClearableInput
                      {...field}
                      value={field.value ?? ""}
                      type="email"
                      autoComplete="off"
                      placeholder="name@company.com"
                      startIcon={<Mail />}
                      onClear={() => form.setValue("email", "", { shouldDirty: true })}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="company"
              render={({ field }) => (
                <FormItem>
                  <FormLabel optional>公司或团队</FormLabel>
                  <FormControl>
                    <ClearableInput
                      {...field}
                      value={field.value ?? ""}
                      autoComplete="off"
                      maxLength={120}
                      placeholder="例如：安全运营中心"
                      startIcon={<Building2 />}
                      onClear={() => form.setValue("company", "", { shouldDirty: true })}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </FormSection>

          <FormSection title={ssoOnlyMode ? "角色与访问" : "凭证与角色"}>
            {!ssoOnlyMode && (
              <FieldLayout>
                <Label>初始凭证方式</Label>
                <div
                  role="radiogroup"
                  aria-label="初始凭证方式"
                  className="flex flex-col gap-2"
                >
                  {(
                    [
                      ["password", "设置初始密码", "管理员设置密码并线下告知"],
                      ["invite", "生成一次性激活链接", "72 小时有效，由本人设置密码"],
                    ] as const
                  ).map(([value, label, hint]) => {
                    const selected = mode === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setMode(value);
                          form.setValue("inviteOnly", value === "invite");
                          form.clearErrors("password");
                        }}
                        className={
                          "flex items-start gap-3 rounded-lg border-[0.5px] px-3.5 py-2.5 text-left text-sm transition-[border-color,background-color,box-shadow] duration-150 " +
                          (selected
                            ? "border-primary bg-accent/55 text-foreground [box-shadow:inset_0_0_0_0.5px_var(--primary)]"
                            : "border-input bg-card text-muted-foreground [box-shadow:var(--control-shadow)] hover:border-[var(--control-hover-border)] hover:bg-[var(--surface-subtle)]")
                        }
                      >
                        <span
                          aria-hidden="true"
                          className={
                            "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border transition-colors " +
                            (selected ? "border-primary bg-primary" : "border-[var(--control-hover-border)] bg-card")
                          }
                        >
                          {selected && <span className="size-1.5 rounded-full bg-white" />}
                        </span>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="font-medium leading-5 text-foreground">{label}</span>
                          <span className="text-xs leading-[18px] text-muted-foreground">{hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </FieldLayout>
            )}
            {!ssoOnlyMode && mode === "password" && (
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>初始密码</FormLabel>
                  <FormControl>
                    <PasswordInput
                      {...field}
                      toggleLabel="初始密码"
                      autoComplete="new-password"
                      placeholder="至少 10 位，可一键生成"
                      value={field.value ?? ""}
                      onGenerate={(generated) =>
                        form.setValue("password", generated, {
                          shouldDirty: true,
                          shouldValidate: true,
                        })
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            )}
            <FormField
              control={form.control}
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>角色</FormLabel>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={!isSuperAdmin}
                  >
                    <FormControl>
                      <SelectTrigger aria-label="角色">
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="member">成员</SelectItem>
                      {isSuperAdmin && (
                        <>
                          <SelectItem value="admin">管理员</SelectItem>
                          <SelectItem value="super_admin">超级管理员</SelectItem>
                        </>
                      )}
                    </SelectContent>
                  </Select>
                  {!isSuperAdmin && (
                    <FieldHint>管理员角色仅可由超级管理员分配</FieldHint>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          </FormSection>

          {form.formState.errors.root && (
            <p role="alert" className="m-0 text-xs font-medium leading-[18px] text-destructive">
              {form.formState.errors.root.message}
            </p>
          )}
        </form>
      </Form>
    </FormDialog>
  );
}
