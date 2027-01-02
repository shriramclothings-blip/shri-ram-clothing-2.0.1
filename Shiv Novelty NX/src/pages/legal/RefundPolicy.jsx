import LegalPage, { Section, Sub, InfoBox, BRAND, COMPANY, SUPPORT } from './LegalPage';

export default function RefundPolicy() {
  return (
    <LegalPage title="Order & Sale Policy" lastUpdated="January 2, 2027">
      <InfoBox>
        {BRAND}, operated by {COMPANY}, inspects and verifies every order before dispatch to ensure product quality and accurate fulfillment.
      </InfoBox>

      <Section num="1" title="Quality Verification">
        <Sub>
          Every item is carefully checked for quality, completeness, and secure packaging prior to dispatch. Please verify your selected product details, variants, and delivery address carefully before completing checkout.
        </Sub>
      </Section>

      <Section num="2" title="Order Assistance">
        <Sub>
          For any questions regarding your order, invoice, or shipment tracking, please contact our dedicated support team at {SUPPORT}.
        </Sub>
      </Section>
    </LegalPage>
  );
}
