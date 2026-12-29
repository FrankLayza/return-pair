import { useState } from "react";
import { ArrowDownRight, ArrowRight, Check, LockKeyhole } from "lucide-react";
const steps = [
  [
    "Pair at checkout",
    "Bob books a printmaking workshop. His payment and return requests share one booking reference.",
    "Payment paired",
    "Bob",
    "Fieldwork Studio",
  ],
  [
    "Approve the refund",
    "The studio cancels. Bob is offline, but the organizer can send the full amount to his saved destination.",
    "Refund sent",
    "Fieldwork Studio",
    "Bob",
  ],
  [
    "Check the return",
    "Bob reopens his booking and syncs. He can see the refund without sending a wallet address to support.",
    "Refund received",
    "Fieldwork Studio",
    "Bob",
  ],
];
export function Story() {
  const [index, set] = useState(0);
  const [, , status, from, to] = steps[index];
  return (
    <section id="how" className="story">
      <div className="wrap walk">
        <div>
          <h2>
            One booking.
            <br />
            Two requests.
          </h2>
          {steps.map(([name, body], i) => (
            <div key={name} className="beat">
              <button
                aria-expanded={index === i}
                aria-controls={"step" + i}
                onClick={() => set(i)}
              >
                <span>0{i + 1}</span>
                {name}
                {index === i ? <ArrowDownRight /> : <ArrowRight />}
              </button>
              <p hidden={index !== i} id={"step" + i}>
                {body}
              </p>
            </div>
          ))}
        </div>
        <div className="example" data-range="0 0.78">
          <div className="slip">
            <div className="ref">
              <span>Example booking</span>
              <code>RP-0418</code>
            </div>
            <strong>Landscape printmaking</strong>
            <div className={index === 0 ? "flow" : "flow reversed"} key={index}>
              <span className="sr-only">
                {from} to {to}
              </span>
              <span aria-hidden="true">Bob</span>
              <span className="direction" aria-hidden="true">
                <ArrowRight />
              </span>
              <span aria-hidden="true">Fieldwork Studio</span>
            </div>
            <div className="receipt" role="status">
              <b>0.005 tBNB</b>
              <span>
                {index === 0 ? <LockKeyhole /> : <Check />}
                {status}
              </span>
            </div>
          </div>
          <button className="advance" onClick={() => set((index + 1) % 3)}>
            {
              ["Next: merchant approval", "Next: buyer sync", "Replay example"][
                index
              ]
            }{" "}
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}
export const faq = [
  [
    "Is this real money?",
    "No. This is a local simulation with test amounts. Both roles share the same demo data. No wallet, real transfer or live Privacy Pools connection is involved.",
  ],
  [
    "What stays private?",
    "The proposed flow avoids giving support a public refund address. The merchant still knows the booking, amount and paired requests. The demo uses sample IDs and provides no financial privacy.",
  ],
  [
    "Can the merchant change the destination?",
    "The return request is fixed at checkout. The demo rejects changes and keeps a single refund attempt for each booking.",
  ],
  [
    "Are refunds guaranteed?",
    "The merchant must approve and fund a refund. If a confirmation goes missing, check the original attempt before taking further action.",
  ],
];
