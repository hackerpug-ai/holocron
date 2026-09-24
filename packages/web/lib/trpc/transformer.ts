/**
 * The gate's curl posts `{ json: input }`. The browser client sends the input
 * itself. deserialize accepts either shape; serialize leaves values alone so
 * the wire format stays the one the client already reads.
 */
export const trpcJsonEnvelope = {
  serialize: (value: unknown) => value,
  deserialize: (value: unknown) => {
    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === 1 &&
      "json" in value
    ) {
      return (value as { json: unknown }).json;
    }
    return value;
  },
};
