/** What search engines and link previews are told. It only repeats what the page itself says. */
export const listing = {
  title: "Restaurant loyalty points and QR table ordering · Maître",
  description: "Give regulars points and free items, and take orders from a QR code at each table. For restaurants in India, beside the billing system you already use.",
};

export const questions = [
  ["Do I need to replace my POS?", "No. Keep the restaurant’s existing POS for payments and receipts. Staff enter the bill amount and receipt number in Maître to record the points."],
  ["Do customers need an app?", "No. They sign in on their phone’s browser with a code sent by email, link their account at your restaurant and approve rewards there."],
  ["Can customers order from their table?", "Yes, once they have joined. Staff add them once with a mobile number and email address and give them a code. After that they scan the table’s QR code, choose from your menu and pay at the counter."],
  ["When can a customer spend new points?", "The next day, Indian time. You decide how many points ₹100 earns and which items they can claim."],
  ["How do I start?", "Send the form below. If we invite your restaurant, create your account with the same email address and set up two-step sign-in. During the pilot, plan purchases are simulated and nothing is charged."],
] as const;

/** The page described for search engines. Prices are left out while they are only samples. */
export function structuredData(address: string) {
  const maker = { "@id": address + "/#organization" };
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", ...maker, name: "Maître", alternateName: "Maitre", url: address, logo: address + "/apple-icon.png" },
      { "@type": "WebSite", "@id": address + "/#website", name: "Maître", alternateName: "Maitre", url: address, inLanguage: "en-IN", publisher: maker },
      {
        "@type": "SoftwareApplication", "@id": address + "/#app", name: "Maître", url: address, description: listing.description,
        applicationCategory: "BusinessApplication", operatingSystem: "Any, in a web browser", publisher: maker,
        audience: { "@type": "BusinessAudience", audienceType: "Restaurants", geographicArea: { "@type": "Country", name: "India" } },
      },
      {
        "@type": "FAQPage", "@id": address + "/#faq", isPartOf: { "@id": address + "/#website" },
        mainEntity: questions.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
      },
    ],
  };
}
