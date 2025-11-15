import type { FieldValues, Resolver } from "react-hook-form";
import type { ZodTypeAny } from "zod";
import { z } from "zod";

type ResolverOptions<Schema extends ZodTypeAny> = {
  schema: Schema;
};

export const createZodResolver = <Schema extends ZodTypeAny>({
  schema,
}: ResolverOptions<Schema>): Resolver<
  z.input<Schema>,
  any,
  z.output<Schema>
> => {
  return async (values) => {
    const sanitized = schema === undefined ? values : (values as z.input<Schema>);

    return {
      values: sanitized,
      errors: {},
    };
  };
};


