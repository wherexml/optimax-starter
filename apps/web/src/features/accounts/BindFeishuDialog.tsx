import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { useForm } from "react-hook-form";

import { feishuIdentitySchema, type FeishuIdentityInput } from "@optimax-starter/api";
import { FormDialog } from "@/components/ui/FormDialog";
import {
  FieldHint,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { ClearableInput } from "@/components/ui/input-group";
import { request, type Account } from "@/console-client";

export function BindFeishuDialog({
  account,
  trigger,
  close,
}: {
  account: Account;
  trigger: HTMLElement | null;
  close: (message?: string) => void;
}) {
  const initialOpenId = account.feishuOpenId ?? "";
  const form = useForm<FeishuIdentityInput>({
    resolver: zodResolver(feishuIdentitySchema),
    defaultValues: { openId: initialOpenId },
  });
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: (values: FeishuIdentityInput) =>
      request<{ feishuOpenId: string | null }>(
        `/accounts/${account.id}/feishu-identity`,
        "PUT",
        { openId: values.openId.trim() },
      ),
    onSuccess: async (result) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["accounts"] }),
        cache.invalidateQueries({ queryKey: ["audit"] }),
      ]);
      close(
        result.feishuOpenId
          ? `已绑定 ${account.name} 的飞书身份`
          : `已解绑 ${account.name} 的飞书身份`,
      );
    },
    onError: (error) =>
      form.setError("openId", { message: error.message }, { shouldFocus: true }),
  });

  const submit = form.handleSubmit((values) => {
    if (values.openId.trim() === initialOpenId) {
      close();
      return;
    }
    save.mutate(values);
  });

  return (
    <FormDialog
      open
      title={`飞书身份绑定（${account.name}）`}
      size="sm"
      submitText="保存绑定"
      loading={save.isPending}
      formId="bind-feishu-identity"
      onCloseAutoFocus={(e) => {
        if (trigger?.isConnected) {
          e.preventDefault();
          trigger.focus();
        }
      }}
      onOpenChange={(open) => {
        if (!open && !save.isPending) close();
      }}
    >
      <Form {...form}>
        <form
          noValidate
          id="bind-feishu-identity"
          onSubmit={submit}
          className="flex flex-col gap-4"
        >
          <FormField
            control={form.control}
            name="openId"
            render={({ field }) => (
              <FormItem>
                <FormLabel optional>飞书应用级 open_id</FormLabel>
                <FormControl>
                  <ClearableInput
                    {...field}
                    autoFocus
                    autoComplete="off"
                    maxLength={128}
                    placeholder="例如：ou_xxxxxxxxxxxxxxxxxxxxxxxx"
                    startIcon={<Link2 />}
                    onClear={() => form.setValue("openId", "", { shouldDirty: true })}
                  />
                </FormControl>
                <FieldHint>
                  留空保存可解绑。若成员首次飞书登录因未关联账户被拒，可直接从「操作日志」的
                  SSO 登录失败记录中复制其应用级 open_id。
                </FieldHint>
                <FormMessage />
              </FormItem>
            )}
          />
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
