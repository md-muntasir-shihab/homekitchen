export type Lang = 'bn' | 'en';

export interface StorefrontCopy {
  navMenu: string;
  navTrack: string;
  navStory: string;
  navAreas: string;
  navHelpline: string;
  bagButton: string;
  exploreMenu: string;
  todaysMenuHeading: string;
  todaysMenuSubtitle: string;
  deliveryTimeLabel: string;
  orderUntilLabel: string;
  slotClosed: string;
  slotPaused: string;
  slotClosedBanner: string;
  slotPausedBanner: string;
  bottomNav: {
    menu: string;
    track: string;
    story: string;
    areas: string;
    bag: string;
    call: string;
  };
  categories: {
    all: string;
    rice: string;
    meat: string;
    fish: string;
    dal_bhorta: string;
    egg_side: string;
  };
  portionLabel: string;
  customLabel: string;
  wholeOnlyHint: string;
  addToBag: string;
  addedToast: string;
  viewBag: string;
  emptyCategory: string;
  deliveryAreasHeading: string;
  deliveryAreasSub: string;
  deliveryFeeLabel: string;
  freeOnBoxes: (n: string) => string;
  footerNote: string;
  helplineLabel: string;
  cartTitle: string;
  cartSubtitle: (count: string) => string;
  cartEmptyTitle: string;
  cartEmptyDesc: string;
  browseDishesBtn: string;
  clearBag: string;
  subtotal: string;
  packaging: string;
  deliveryFee: string;
  freeText: string;
  grandTotal: string;
  advanceDue: string;
  codDue: string;
  freeDeliveryProgress: (remaining: string) => string;
  freeDeliveryUnlocked: string;
  proceedCheckout: string;
  backToBag: string;
  checkoutHeading: string;
  mobileLabel: string;
  mobilePlaceholder: string;
  nameLabel: string;
  namePlaceholder: string;
  zoneLabel: string;
  addressLabel: string;
  addressPlaceholder: string;
  floorLabel: string;
  floorPlaceholder: string;
  deliveryNoteLabel: string;
  deliveryNoteOptional: string;
  deliveryNotePlaceholder: string;
  advanceHeading: string;
  advanceSubtitle: (amount: string) => string;
  senderLabel: string;
  trxLabel: string;
  paidAmountLabel: string;
  confirmOrder: string;
  submittingOrder: string;
  orderConfirmedTitle: string;
  orderConfirmedSub: string;
  boxTokenLabel: string;
  trackLiveOrderBtn: string;
  saveInvoicePngBtn: string;
  doneButton: string;
  fullCodNote: string;
}

export const COPY: Record<Lang, StorefrontCopy> = {
  bn: {
    navMenu: 'আজকের মেনু',
    navTrack: 'অর্ডার ট্র্যাক',
    navStory: 'আমাদের গল্প',
    navAreas: 'ডেলিভারি এরিয়া',
    navHelpline: 'যোগাযোগ',
    bagButton: 'অর্ডার ব্যাগ',
    exploreMenu: 'আজকের মেনু দেখুন',
    todaysMenuHeading: 'আজকের রান্না',
    todaysMenuSubtitle:
      'প্রতিটি পদ আলাদাভাবে আপনার পছন্দমতো পরিমাণে বেছে নিন — গরম ও তাজা পরিবেশন।',
    deliveryTimeLabel: 'ডেলিভারি সময়',
    orderUntilLabel: 'অর্ডার শেষ',
    slotClosed: 'বুকিং বন্ধ',
    slotPaused: 'সাময়িক বিরতি',
    slotClosedBanner:
      'এই মিল স্লটের অর্ডার সময় শেষ হওয়ায় বুকিং এখন বন্ধ রয়েছে। পরবর্তী স্লট চালু হলে আবার অর্ডার করতে পারবেন।',
    slotPausedBanner:
      'এই মিল স্লটের বুকিং সাময়িকভাবে স্থগিত রয়েছে। অনুগ্রহ করে একটু পর আবার চেষ্টা করুন।',
    bottomNav: {
      menu: 'মেনু',
      track: 'ট্র্যাক',
      story: 'গল্প',
      areas: 'এরিয়া',
      bag: 'ব্যাগ',
      call: 'কল',
    },
    categories: {
      all: 'সব খাবার',
      rice: 'ভাত ও পোলাও',
      meat: 'মাংস',
      fish: 'মাছ',
      dal_bhorta: 'ডাল ও ভর্তা',
      egg_side: 'ডিম ও অন্যান্য',
    },
    portionLabel: 'পরিমাণ বেছে নিন',
    customLabel: 'কাস্টম',
    wholeOnlyHint: 'পূর্ণ সংখ্যায় অর্ডারযোগ্য',
    addToBag: 'ব্যাগে যোগ করুন',
    addedToast: 'ব্যাগে যোগ হয়েছে',
    viewBag: 'ব্যাগ দেখুন',
    emptyCategory: 'এই ক্যাটাগরিতে এখন কোনো খাবার নেই।',
    deliveryAreasHeading: 'ডেলিভারি এরিয়া ও চার্জ',
    deliveryAreasSub: 'খুলনা বিশ্ববিদ্যালয় ও আশপাশের এলাকায় নির্ধারিত সময়ে গরম খাবার পৌঁছে দেওয়া হয়।',
    deliveryFeeLabel: 'ডেলিভারি চার্জ',
    freeOnBoxes: (n) => `${n}+ আইটেমে ফ্রি ডেলিভারি`,
    footerNote: 'খাঁটি ঘরোয়া রান্না — প্রতিদিন তাজা উপকরণে তৈরি।',
    helplineLabel: 'হেল্পলাইন',
    cartTitle: 'আপনার অর্ডার ব্যাগ',
    cartSubtitle: (count) => `${count}টি আইটেম নির্বাচিত`,
    cartEmptyTitle: 'আপনার ব্যাগ এখনো খালি',
    cartEmptyDesc: 'মেনু থেকে ভাত, তরকারি, ডাল বা ভর্তা পছন্দমতো পরিমাণে যোগ করুন।',
    browseDishesBtn: 'মেনু দেখুন',
    clearBag: 'ব্যাগ খালি করুন',
    subtotal: 'খাবারের মোট মূল্য',
    packaging: 'প্যাকেজিং চার্জ',
    deliveryFee: 'ডেলিভারি চার্জ',
    freeText: 'ফ্রি',
    grandTotal: 'সর্বমোট বিল',
    advanceDue: 'অগ্রিম পেমেন্ট',
    codDue: 'ডেলিভারিতে নগদ পরিশোধ',
    freeDeliveryProgress: (remaining) =>
      `আরও ${remaining}টি মূল খাবার যোগ করলেই ডেলিভারি ফ্রি পাবেন`,
    freeDeliveryUnlocked: 'অভিনন্দন! আপনার অর্ডারে ডেলিভারি সম্পূর্ণ ফ্রি',
    proceedCheckout: 'ডেলিভারি তথ্য দিন',
    backToBag: 'ব্যাগে ফিরুন',
    checkoutHeading: 'ডেলিভারি ঠিকানা ও নিশ্চিতকরণ',
    mobileLabel: 'মোবাইল নম্বর *',
    mobilePlaceholder: '০১৭XXXXXXXX',
    nameLabel: 'আপনার নাম *',
    namePlaceholder: 'যেমন: তানভীর আহমেদ',
    zoneLabel: 'ডেলিভারি এরিয়া *',
    addressLabel: 'মেস / হল / বাসার ঠিকানা *',
    addressPlaceholder: 'মেস বা হলের নাম, রোড / গলি নম্বর',
    floorLabel: 'তলা / রুম নম্বর',
    floorPlaceholder: 'যেমন: ৩য় তলা, রুম ৩০৪',
    deliveryNoteLabel: 'ডেলিভারি নোটস',
    deliveryNoteOptional: 'ঐচ্ছিক',
    deliveryNotePlaceholder: 'রাইডারের জন্য কোনো নির্দেশনা থাকলে লিখুন (যেমন: গেটে এসে কল দিন)...',
    advanceHeading: 'অগ্রিম পেমেন্ট তথ্য',
    advanceSubtitle: (amount) =>
      `অর্ডার নিশ্চিত করতে ন্যূনতম ${amount} টাকা সেন্ড মানি করে TrxID দিন।`,
    senderLabel: 'যে নম্বর থেকে পাঠিয়েছেন *',
    trxLabel: 'ট্রানজেকশন আইডি (TrxID) *',
    paidAmountLabel: 'পাঠানো টাকার পরিমাণ *',
    confirmOrder: 'অর্ডার কনফার্ম করুন',
    submittingOrder: 'অর্ডার জমা হচ্ছে…',
    orderConfirmedTitle: 'আপনার অর্ডার কনফার্ম হয়েছে',
    orderConfirmedSub: 'আমাদের রান্নাঘরে আপনার অর্ডার পৌঁছে গেছে। নির্ধারিত সময়ে খাবার পৌঁছে যাবে।',
    boxTokenLabel: 'অর্ডার টোকেন',
    trackLiveOrderBtn: 'লাইভ অর্ডার ও রাইডার ট্র্যাক করুন',
    saveInvoicePngBtn: 'ইনভয়েস সেভ করুন (PNG)',
    doneButton: 'ঠিক আছে',
    fullCodNote: 'সম্পূর্ণ টাকা খাবার হাতে পেয়ে ক্যাশে পরিশোধ করতে পারবেন।',
  },
  en: {
    navMenu: 'Menu',
    navTrack: 'Track Order',
    navStory: 'Our Story',
    navAreas: 'Delivery Areas',
    navHelpline: 'Helpline',
    bagButton: 'Order Bag',
    exploreMenu: 'Explore Today’s Menu',
    todaysMenuHeading: 'Today’s Kitchen Menu',
    todaysMenuSubtitle:
      'Pick rice, curries, dal, and bhorta separately in the exact portion you want — served steaming warm.',
    deliveryTimeLabel: 'Delivery Window',
    orderUntilLabel: 'Order until',
    slotClosed: 'Closed',
    slotPaused: 'Paused',
    slotClosedBanner:
      'Ordering for this meal slot is currently closed. Please select another open slot or check back once reopened.',
    slotPausedBanner:
      'This meal slot is temporarily paused. Please check back shortly.',
    bottomNav: {
      menu: 'Menu',
      track: 'Track',
      story: 'Story',
      areas: 'Areas',
      bag: 'Bag',
      call: 'Call',
    },
    categories: {
      all: 'All Dishes',
      rice: 'Rice & Polao',
      meat: 'Meat',
      fish: 'Fish',
      dal_bhorta: 'Dal & Bhorta',
      egg_side: 'Eggs & Sides',
    },
    portionLabel: 'Choose portion',
    customLabel: 'Custom',
    wholeOnlyHint: 'Whole units only',
    addToBag: 'Add to Bag',
    addedToast: 'Added to bag',
    viewBag: 'View Bag',
    emptyCategory: 'No dishes are listed in this category right now.',
    deliveryAreasHeading: 'Delivery Areas & Fees',
    deliveryAreasSub: 'Warm foil-packed meals delivered on schedule around Khulna University.',
    deliveryFeeLabel: 'Delivery fee',
    freeOnBoxes: (n) => `Free delivery on ${n}+ packs`,
    footerNote: 'Fresh homestyle meals cooked daily in small batches.',
    helplineLabel: 'Helpline',
    cartTitle: 'Your Order Bag',
    cartSubtitle: (count) => `${count} item(s) selected`,
    cartEmptyTitle: 'Your bag is empty',
    cartEmptyDesc: 'Add rice, curries, dal, or bhorta separately from today’s menu.',
    browseDishesBtn: 'Browse Menu',
    clearBag: 'Clear bag',
    subtotal: 'Items Subtotal',
    packaging: 'Packaging',
    deliveryFee: 'Delivery Fee',
    freeText: 'Free',
    grandTotal: 'Total Payable',
    advanceDue: 'MFS Advance',
    codDue: 'Cash on Delivery',
    freeDeliveryProgress: (remaining) =>
      `Add ${remaining} more main item(s) to unlock free delivery`,
    freeDeliveryUnlocked: 'Free delivery unlocked for your order',
    proceedCheckout: 'Continue to Delivery',
    backToBag: 'Back to Bag',
    checkoutHeading: 'Delivery Details & Confirmation',
    mobileLabel: 'Mobile Number *',
    mobilePlaceholder: '017XXXXXXXX',
    nameLabel: 'Full Name *',
    namePlaceholder: 'e.g. Tanvir Ahmed',
    zoneLabel: 'Delivery Area *',
    addressLabel: 'Mess / Hall / Building Address *',
    addressPlaceholder: 'Hall or mess name, lane & landmark',
    floorLabel: 'Floor / Room',
    floorPlaceholder: 'e.g. 3rd Floor, Room 304',
    deliveryNoteLabel: 'Delivery Notes',
    deliveryNoteOptional: 'Optional',
    deliveryNotePlaceholder: 'Any gate or drop-off instructions for the rider (e.g. call at main gate)...',
    advanceHeading: 'Advance Payment Details',
    advanceSubtitle: (amount) =>
      `Please send at least ${amount} via Send Money and enter your TrxID to confirm.`,
    senderLabel: 'Sender Number *',
    trxLabel: 'Transaction ID (TrxID) *',
    paidAmountLabel: 'Amount Sent (৳) *',
    confirmOrder: 'Confirm Order',
    submittingOrder: 'Confirming…',
    orderConfirmedTitle: 'Order Confirmed',
    orderConfirmedSub: 'Your order is with our kitchen and will arrive hot during the delivery window.',
    boxTokenLabel: 'Order Token',
    trackLiveOrderBtn: 'Track Live Order & Rider Map',
    saveInvoicePngBtn: 'Save Invoice (PNG)',
    doneButton: 'Done',
    fullCodNote: 'Pay the full amount in cash when your meal arrives.',
  },
};
