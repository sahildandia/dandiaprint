export default function HowItWorks() {
  const steps = [
    ["Scan the shop QR", "Every shop has a unique QR. It opens that shop's page with its own prices."],
    ["Upload your files", "Upload one or multiple PDF / JPEG files — or Front & Back JPEG photos for ID cards with automatic background cleanup."],
    ["Choose settings", "Colour or B&W, paper size, sides, copies, page range, orientation."],
    ["Pay securely", "Pay with Razorpay. The server verifies the payment before anything prints."],
    ["Automatic printing", "The shop's Print Agent receives only your paid job and sends it to the printer."],
    ["Collect", "Show your order ID or 4-digit PIN at the shop."],
  ];
  return (
    <div className="mx-auto max-w-2xl px-4 py-14">
      <h1 className="text-3xl font-bold">How SahilPrint works</h1>
      <ol className="mt-8 space-y-4">
        {steps.map(([t, d], i) => (
          <li key={t} className="card flex gap-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">{i + 1}</span>
            <div><h2 className="font-semibold">{t}</h2><p className="text-sm text-slate-600">{d}</p></div>
          </li>
        ))}
      </ol>
    </div>
  );
}
