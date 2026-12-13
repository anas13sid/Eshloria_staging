/* ==========================================================================
   ESHLORIA — STORE SETTINGS & PRODUCT DATA
   --------------------------------------------------------------------------
   This is the ONLY file you need to edit for day-to-day changes:
     1. STORE_SETTINGS  → contact number, WhatsApp, UPI ID, offer text
     2. PRODUCTS        → your products (name, price, photos, description)

   Tips:
   - Keep the quotes ' ' around text values.
   - Keep the comma , at the end of every line inside { }.
   - After saving, refresh the browser to see your changes.
   ========================================================================== */


/* --------------------------------------------------------------------------
   1. STORE SETTINGS
   -------------------------------------------------------------------------- */
export const STORE_SETTINGS = {
  storeName: 'Eshloria Beauty & Wellness',

  // WhatsApp number that receives orders.
  // Format: country code + number, NO "+", NO spaces. Example: '919812345678'
  // (Set to the customer care number printed on the LUMEVIA box — change it if
  //  your WhatsApp is on a different number.)
  whatsappNumber: '916361651534',

  // Optional manual payment details. Set the VITE_UPI_* values in .env.local.
  upiId: import.meta.env?.VITE_UPI_ID || '',
  upiPayeeName: 'Eshloria Beauty & Wellness',
  upiQrImage: import.meta.env?.VITE_UPI_QR_IMAGE || '',

  // Shown on the Contact page, footer and policy pages.
  email: 'hello@eshloria.com',
  phoneDisplay: '+91 63616 51534',

  // Gold bar at the very top of every page. Set to '' to hide it.
  offerBanner: 'Free shipping on LUMEVIA',

  // Delivery charge in ₹ added to every order. 0 = free shipping.
  shippingFee: 0,

  // Home page "Our Products" and the Products page: fill the row up to 3 with "Launching Soon"
  // cards (they disappear automatically as you add products). false = hide them.
  showLaunchingSoon: true,

  // Short delivery & returns lines shown on the product page.
  // (Keep these in line with your Shipping and Refund policy pages.)
  deliveryInfo: 'Orders are dispatched within 1–2 business days and usually delivered within 3–7 business days across India.',
  returnsInfo: 'Received a damaged or wrong item? Tell us on WhatsApp within 48 hours of delivery with a photo and we will replace it or refund you. Unopened products can be returned within 7 days.',
};


/* --------------------------------------------------------------------------
   2. PRODUCTS
   --------------------------------------------------------------------------
   To add a new product: copy the whole { ... } block below, paste it after
   the last one (add a comma between blocks), and give it a NEW unique id.

   Field guide:
     id               Unique number. Used in the link: /product?id=1
     name             Product name
     tagline          Short line under the name
     headline         (optional) Big line used on the Home page hero
     subline          (optional) Short punchy line, e.g. 'Glow. Hydrate. Protect.'
     category         Used for the filter buttons on the Products page
     price            Selling price in ₹ (number only, no ₹ sign)
     mrp              MRP printed on the pack. If higher than price, it's shown
                      crossed out with "Save ₹…". Use null for none.
     size             Pack size, e.g. '60 ml'
     spf              (optional) e.g. 'SPF 50 PA+++'
     image            Main photo (used on cards and in the cart)
     imageAlt         Describes the main photo (for Google and screen readers)
     gallery          Extra photos for the product page: front, back, box…
     badge            Small label on the card, e.g. 'New Launch'. Use '' for none.
     featured         true = show first
     inStock          false = shows "Out of stock" and disables the buttons
     shortDescription One or two lines for product cards
     description      Full paragraph for the product page
     highlights       Short benefit chips
     ingredients      Key ingredients and what they do
     fullIngredients  Complete ingredient list exactly as printed on the pack
     whoCanUse        Who the product is for
     howToUse         Steps, in order
     caution          Safety note from the pack
     safety           Testing / manufacturing information
     faqs             Questions and answers
     reviews          Verified customer reviews ONLY. Format:
                      { name: 'Priya S.', city: 'Pune', rating: 5, text: 'Loved it…' }
   -------------------------------------------------------------------------- */
export const PRODUCTS = [
  {
    id: 1,
    name: 'LUMEVIA',
    tagline: 'All-in-One Skin Brightening Perfector',
    headline: 'Your Complete Daily Skin Perfector',
    subline: 'Glow. Hydrate. Protect. All in One.',
    category: 'Face Care',
    price: 470,
    mrp: 490,
    size: '60 ml',
    spf: 'SPF 50 PA+++',
    image: '/images/lumevia-cream.png',
    imageAlt: 'Eshloria LUMEVIA All-in-One Skin Perfecting Cream, SPF 50 PA+++, 60 ml black and gold tube with a swirl of cream',
    gallery: [
      { src: '/images/lumevia-tube-front.jpg', alt: 'LUMEVIA 60 ml tube, front view, black with gold lettering' },
      { src: '/images/lumevia-box-front.jpg', alt: 'LUMEVIA box, front, on a white marble stand with ferns' },
      { src: '/images/lumevia-box-back-ingredients.jpg', alt: 'LUMEVIA box, back panel with description, how to use and full ingredient list' },
      { src: '/images/lumevia-box-back-details.jpg', alt: 'LUMEVIA box, back panel with MRP, manufacturer details and customer care number' }
    ],
    badge: 'New Launch',
    featured: true,
    inStock: true,
    shortDescription: 'SPF 50 PA+++ sun protection, lasting hydration and a natural glow in one lightweight cream.',
    description:
      'Protect, hydrate and brighten your skin every day with LUMEVIA — a lightweight SPF 50 PA+++ ' +
      'moisturiser and brightening cream. Enriched with skin-loving moisturisers and brightening ingredients, ' +
      'it helps shield the skin from harmful UV rays while providing long-lasting hydration. Its non-greasy, ' +
      'fast-absorbing formula helps reduce the appearance of dullness, leaving your skin looking smoother, ' +
      'softer and naturally radiant. Suitable for daily use on all skin types.',
    highlights: ['SPF 50 PA+++', 'Instant Glow', 'Long-lasting Hydration', 'Non-greasy', 'Dermatologically Tested'],
    ingredients: [
      { name: 'Niacinamide',   benefit: 'Helps even out skin tone and smooth the look of pores.' },
      { name: 'Alpha Arbutin', benefit: 'Helps reduce the appearance of dark spots and dullness.' },
      { name: 'Vitamin C',     benefit: 'Brightens and boosts a fresh, radiant look.' },
      { name: 'Glutathione',   benefit: 'Supports a clear, luminous-looking complexion.' },
      { name: 'Vitamin E',     benefit: 'Nourishes and helps protect the skin barrier.' },
      { name: 'Grapeseed Oil', benefit: 'Lightweight hydration that keeps skin soft and supple.' }
    ],
    // Copied from the back of the box.
    fullIngredients:
      'Aqua, EDTA Disodium, Allantoin, Niacinamide, Ceramide Complex, Betaine, Shea Butter, Arlacel 165, ' +
      'Cetyl Alcohol, Isopropyl Myristate, Tocopheryl Acetate (Vitamin E), Cetostearyl Alcohol, Glutathione, ' +
      'Alpha Arbutin, Tranexamic Acid, Salicylic Acid, Sodium Hyaluronate, Ethyl Ascorbic Acid (Vitamin C), ' +
      'OMC, Octocrylene, Suncat Tinosorb M, Avobenzone, Titanium Dioxide, Ultrez 20, Phenoxyethanol, ' +
      'Ethylhexylglycerin, Ferulic Acid, Fragrance.',
    whoCanUse: [
      'All skin types — normal, dry, oily and combination.',
      'Anyone who wants daily sun protection with a natural, healthy-looking glow.',
      'Perfect as the final step of your morning skincare routine.',
      'Sensitive skin? Do a small patch test on your inner arm 24 hours before first use.'
    ],
    howToUse: [
      'Cleanse and dry your face and neck thoroughly.',
      'Apply a generous amount evenly to the face, neck and other exposed areas.',
      'Gently massage until fully absorbed.',
      'Apply 15–20 minutes before sun exposure. Use daily as the final step of your morning routine.',
      'Reapply as needed, especially after sweating or towel drying.'
    ],
    caution: 'Avoid contact with the eyes. If contact occurs, rinse thoroughly with water. Store in a cool, dry place away from direct sunlight. Keep out of reach of children.',
    safety: [
      'Dermatologically tested.',
      'SPF 50 PA+++ sun protection.',
      'Manufactured by Encapture Professional LLP, Bawana Industrial Area, Delhi – 110039.',
      'Marketed by Eshloria Beauty.',
      'Test reports are available on request — message us on WhatsApp.'
    ],
    faqs: [
      { q: 'Is LUMEVIA a sunscreen or a moisturiser?',
        a: 'Both. LUMEVIA gives you SPF 50 PA+++ sun protection, long-lasting hydration and a brightening glow in one cream — so you can skip extra steps.' },
      { q: 'Will it feel greasy on oily skin?',
        a: 'No. The formula is non-greasy and fast-absorbing, and it is suitable for all skin types, including oily and combination skin.' },
      { q: 'When should I apply it?',
        a: 'Every morning as the last step of your skincare routine, 15–20 minutes before going out. Reapply as needed, especially after sweating or towel drying.' },
      { q: 'Can men use LUMEVIA?',
        a: 'Yes. LUMEVIA is suitable for everyone who wants daily sun protection and a healthy-looking glow.' },
      { q: 'How do I pay?',
        a: 'At checkout you can pay with any UPI app — GPay, PhonePe, Paytm and more. Payment is processed through Razorpay.' },
      { q: 'How long does delivery take?',
        a: 'Orders are dispatched within 1–2 business days and usually delivered within 3–7 business days across India. Shipping is free.' }
    ],
    // Add real reviews from customers here (never invented ones).
    reviews: []
  }

  /* Example of a second product.
     To use it: delete this comment line and the closing comment line at the end.
  ,{
    id: 2,
    name: 'New Product',
    tagline: 'Short tagline here',
    category: 'Face Care',
    price: 699,
    mrp: 899,
    size: '30 ml',
    image: '/images/your-photo.png',
    imageAlt: 'Describe your photo here',
    gallery: [],
    badge: '',
    featured: false,
    inStock: true,
    shortDescription: 'One or two lines about the product.',
    description: 'A full paragraph about the product.',
    highlights: ['Benefit one', 'Benefit two'],
    ingredients: [ { name: 'Ingredient', benefit: 'What it does.' } ],
    howToUse: ['Step one.', 'Step two.'],
    faqs: [],
    reviews: []
  }
  */
];
