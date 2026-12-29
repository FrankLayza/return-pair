import { Conflict, PRICE, type openDemo } from "./demo.ts";

type Store = ReturnType<typeof openDemo>;
export function action(store: Store, cmd: Record<string, unknown>) {
  if (cmd.type === "list" && !store.list().length) {
    const a = store.book("Alice");
    store.pay(a.id, { request: a.charge, value: PRICE, asset: "tBNB" });
    store.book("Bob");
  }
  const id = String(cmd.id);
  switch (cmd.type) {
    case "list":
      break;
    case "new":
      store.book(String(cmd.buyer));
      break;
    case "pay":
      store.pay(id, {
        request: String(cmd.request),
        value: PRICE,
        asset: "tBNB",
      });
      break;
    case "refund":
      store.refund(id, String(cmd.destination), cmd.lose === true);
      break;
    case "check":
      store.reconcile(id);
      break;
    case "sync":
      store.sync(id);
      break;
    default:
      throw new Conflict("Unsupported demo action.");
  }
  return store.list();
}
