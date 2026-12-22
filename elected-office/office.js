/*
  The one file to change per office.
  Swap the text, colours and photos below and every page (identity kit,
  constituency site, merch, book) updates. Everything here is sample data
  for a made-up office.
*/
window.OFFICE = {
  title: "Senator",
  name: "Adaora Bello",
  initials: "AB",
  role: "Senator for Riverbend Central",
  seat: "Riverbend Central Senatorial District",
  place: "Riverbend Central",
  state: "Oriri State",
  chamber: "The Senate of the Federal Republic of Nigeria",
  assembly: "11th National Assembly",
  elected: "16 January 2027",
  swornIn: "June 2027",
  promise: "Every naira, every project, in public.",

  colours: {
    ink: "#17222d",
    paper: "#f3ede2",
    accent: "#a7813c",
  },

  photos: {
    hero: "img/national-assembly.jpg",
    people: "img/townhall.jpg",
    tee: "img/tee-print.jpg",
  },

  office: {
    address: "14 Market Road, Amaoji",
    hours: "Monday to Friday, 9 am to 4 pm",
  },

  // Stages run in this order on the tracker.
  stages: ["Approved", "Procurement", "On site", "Commissioned"],

  projects: [
    {
      name: "Solar borehole and wash points",
      town: "Amaoji",
      stage: "Commissioned",
      progress: 100,
      budget: "₦18.4m",
      photo: "img/borehole.jpg",
      updates: [
        ["12 Sep 2027", "Handed over to the Amaoji water committee."],
        ["28 Aug 2027", "Water tested and passed by the state laboratory."],
        ["2 Jul 2027", "Drilling finished at 96 metres."],
      ],
    },
    {
      name: "Kurmi to Oke-Ila farm road, 6.2 km",
      town: "Kurmi",
      stage: "On site",
      progress: 55,
      budget: "₦640m",
      photo: "img/road.jpg",
      updates: [
        ["4 Oct 2027", "Kerbs laid on the first 3.4 km."],
        ["9 Aug 2027", "Contractor on site. Grading started at Kurmi junction."],
      ],
    },
    {
      name: "Nkwo-Ede health centre upgrade",
      town: "Nkwo-Ede",
      stage: "On site",
      progress: 70,
      budget: "₦96m",
      photo: "img/clinic.jpg",
      updates: [
        ["1 Oct 2027", "Maternity ward roofed. Solar power next."],
        ["20 Jul 2027", "Work began on the new maternity ward."],
      ],
    },
    {
      name: "Skills and ICT hub",
      town: "Ruwan Sanyi",
      stage: "Procurement",
      progress: 15,
      budget: "₦120m",
      photo: "img/townhall.jpg",
      updates: [["15 Sep 2027", "Tender opened. Bids close 30 October."]],
    },
    {
      name: "Six classroom blocks",
      town: "Oke-Ila",
      stage: "Approved",
      progress: 5,
      budget: "₦210m",
      photo: "",
      updates: [["30 Aug 2027", "Included in the 2028 constituency budget."]],
    },
  ],

  tour: [
    ["24 Jan", "Amaoji", "Town square"],
    ["26 Jan", "Kurmi", "Central mosque grounds"],
    ["29 Jan", "Nkwo-Ede", "Nkwo market"],
    ["31 Jan", "Ruwan Sanyi", "Community primary school"],
    ["2 Feb", "Oke-Ila", "Palace forecourt"],
  ],
};
