/* Shared player data + helpers. Loaded by the browser (window.DATA) and by server.js (require). */
(function(root){
const D={
CSK:"MS Dhoni,WK,90*;Ruturaj Gaikwad,BAT,87;Ravindra Jadeja,AR,90;Suresh Raina,BAT,88*;Matthew Hayden,BAT,86*;Michael Hussey,BAT,85*;Dwayne Bravo,AR,87*;Faf du Plessis,BAT,83;Shivam Dube,AR,85;Deepak Chahar,BOWL,84;R Ashwin,BOWL,82;Muttiah Muralitharan,BOWL,85*;Shane Watson,AR,86*;Ambati Rayudu,BAT,83;Matheesha Pathirana,BOWL,86;Noor Ahmad,BOWL,86",
MI:"Rohit Sharma,BAT,91;Jasprit Bumrah,BOWL,93;Suryakumar Yadav,BAT,92;Hardik Pandya,AR,87;Kieron Pollard,AR,87*;Lasith Malinga,BOWL,90*;Sachin Tendulkar,BAT,88*;Harbhajan Singh,BOWL,84*;Ishan Kishan,WK,84;Quinton de Kock,WK,87;Trent Boult,BOWL,87;Tilak Varma,BAT,87;Krunal Pandya,AR,84;Tim David,BAT,86;Ryan Rickelton,WK,83",
RCB:"Virat Kohli,BAT,93;AB de Villiers,BAT,95*;Chris Gayle,BAT,92*;Yuzvendra Chahal,BOWL,87;Glenn Maxwell,AR,86;Mohammed Siraj,BOWL,86;Rajat Patidar,BAT,86;Anil Kumble,BOWL,84*;Dale Steyn,BOWL,88*;Josh Hazlewood,BOWL,88;Phil Salt,WK,87;Devdutt Padikkal,BAT,82;Jacques Kallis,AR,85*;Rahul Dravid,BAT,83*;Bhuvneshwar Kumar,BOWL,86;Dinesh Karthik,WK,85",
KKR:"Sunil Narine,AR,89;Andre Russell,AR,91;Gautam Gambhir,BAT,85*;Rinku Singh,BAT,86;Varun Chakravarthy,BOWL,87;Venkatesh Iyer,AR,83;Shreyas Iyer,BAT,88;Robin Uthappa,BAT,84*;Brendon McCullum,BAT,87*;Mitchell Starc,BOWL,88;Shakib Al Hasan,AR,85*;Ajinkya Rahane,BAT,83;Lockie Ferguson,BOWL,84;Harshit Rana,BOWL,85",
DC:"Rishabh Pant,WK,89;Virender Sehwag,BAT,90*;David Warner,BAT,90*;Axar Patel,AR,86;Kuldeep Yadav,BOWL,87;Anrich Nortje,BOWL,85;KL Rahul,WK,89;Prithvi Shaw,BAT,79;Shikhar Dhawan,BAT,85*;Mitchell Marsh,AR,85;Tristan Stubbs,BAT,85;Mustafizur Rahman,BOWL,85;Jake Fraser-McGurk,BAT,84",
PBKS:"Arshdeep Singh,BOWL,86;Yuvraj Singh,AR,87*;Marcus Stoinis,AR,85;Liam Livingstone,AR,85;Sam Curran,AR,83;Prabhsimran Singh,WK,84;Marco Jansen,AR,86;Shaun Marsh,BAT,82*;Jonny Bairstow,WK,86;Mayank Agarwal,BAT,81;Shashank Singh,BAT,84;Piyush Chawla,BOWL,76*",
RR:"Sanju Samson,WK,88;Jos Buttler,WK,91;Yashasvi Jaiswal,BAT,88;Shane Warne,BOWL,88*;Ben Stokes,AR,86;Riyan Parag,AR,85;Dhruv Jurel,WK,84;Jofra Archer,BOWL,88;Sandeep Sharma,BOWL,82;Steve Smith,BAT,88*;Wanindu Hasaranga,BOWL,86;Shimron Hetmyer,BAT,84;Rahul Tewatia,AR,81",
SRH:"Travis Head,BAT,90;Heinrich Klaasen,WK,91;Abhishek Sharma,AR,87;Pat Cummins,BOWL,88;Kane Williamson,BAT,87*;Aiden Markram,BAT,86;T Natarajan,BOWL,82;Nitish Kumar Reddy,AR,85;Jaydev Unadkat,BOWL,80;Washington Sundar,AR,84;Umran Malik,BOWL,78;Manish Pandey,BAT,80",
GT:"Shubman Gill,BAT,89;Rashid Khan,BOWL,92;Mohammed Shami,BOWL,87;Sai Sudharsan,BAT,88;David Miller,BAT,85;Prasidh Krishna,BOWL,87;Kagiso Rabada,BOWL,88;Wriddhiman Saha,WK,82;Matthew Wade,WK,81;Mohit Sharma,BOWL,80;Josh Little,BOWL,78;Rahmanullah Gurbaz,WK,82",
LSG:"Nicholas Pooran,WK,89;Mayank Yadav,BOWL,84;Ravi Bishnoi,BOWL,84;Avesh Khan,BOWL,81;Mohsin Khan,BOWL,81;Ayush Badoni,BAT,79;Deepak Hooda,AR,79;Kyle Mayers,AR,81;Mark Wood,BOWL,85;Shamar Joseph,BOWL,80;Krishnappa Gowtham,AR,77",
MORE:"Sheldon Jackson,WK,75;Abhinav Manohar,BAT,76;Kumar Kartikeya,BOWL,76;Mukesh Choudhary,BOWL,77;Pawan Negi,AR,76;Shahbaz Nadeem,BOWL,79;Murugan Ashwin,BOWL,77;Jayant Yadav,BOWL,77;Saurabh Tiwary,BAT,80;Gurkeerat Singh Mann,BAT,77;Rishi Dhawan,AR,76;Shahbaz Ahmed,AR,80;Mahipal Lomror,BAT,78;Akash Deep,BOWL,79;Barinder Sran,BOWL,76;Ankit Rajpoot,BOWL,76;Basil Thampi,BOWL,74;Yash Thakur,BOWL,77;Andrew Tye,BOWL,81;Sam Billings,WK,79;Wayne Parnell,BOWL,79;Chris Woakes,BOWL,82;Jhye Richardson,BOWL,79;Shardul Thakur,AR,83;Harshal Patel,BOWL,84;Nitish Rana,BAT,81;Rahul Tripathi,BAT,80;Karun Nair,BAT,79;Sarfaraz Khan,BAT,78;Priyansh Arya,BAT,79;Vaibhav Suryavanshi,BAT,80;Ashutosh Sharma,BAT,78;Shahrukh Khan,BAT,77;Nehal Wadhera,BAT,77;Angkrish Raghuvanshi,BAT,77;Abdul Samad,BAT,77;Sameer Rizvi,BAT,75;Shubham Dubey,BAT,73;Atharva Taide,BAT,73;Manan Vohra,BAT,76;Mandeep Singh,BAT,76;Ramandeep Singh,AR,77;Naman Dhir,AR,77;Vijay Shankar,AR,78;Harpreet Brar,AR,77;Lalit Yadav,AR,75;Arshad Khan,AR,74;Vipraj Nigam,AR,74;Ajay Mandal,AR,70;Jitesh Sharma,WK,80;Abhishek Porel,WK,78;KS Bharat,WK,76;Anuj Rawat,WK,74;Robin Minz,WK,72;Kumar Kushagra,WK,72;Vishnu Vinod,WK,72;Mukesh Kumar,BOWL,80;Khaleel Ahmed,BOWL,82;Umesh Yadav,BOWL,82;Yash Dayal,BOWL,80;Sai Kishore,BOWL,82;Tushar Deshpande,BOWL,79;Suyash Sharma,BOWL,77;Rahul Chahar,BOWL,79;Ishant Sharma,BOWL,82;Vaibhav Arora,BOWL,80;Anshul Kamboj,BOWL,80;Shivam Mavi,BOWL,77;Vijaykumar Vyshak,BOWL,76;Navdeep Saini,BOWL,77;Mayank Markande,BOWL,76;Akash Madhwal,BOWL,76;Kartik Tyagi,BOWL,75;Chetan Sakariya,BOWL,75;Shreyas Gopal,BOWL,78;Karn Sharma,BOWL,78;Rasikh Salam,BOWL,77;Simarjeet Singh,BOWL,74;Yudhvir Singh,BOWL,73;Gurnoor Brar,BOWL,72;Kamlesh Nagarkoti,BOWL,72;Siddharth Kaul,BOWL,77;Ishan Porel,BOWL,72;Cameron Green,AR,85;Harry Brook,BAT,88;Devon Conway,BAT,84;Rachin Ravindra,AR,83;Daryl Mitchell,AR,83;Moeen Ali,AR,79;Will Jacks,AR,83;Glenn Phillips,BAT,84;Dewald Brevis,BAT,81;Adam Zampa,BOWL,83;Tim Southee,BOWL,82;Matt Henry,BOWL,82;Mitchell Santner,AR,83;Jason Holder,AR,82;Jason Roy,BAT,82;Josh Inglis,WK,84;Rovman Powell,BAT,81;Nathan Ellis,BOWL,80;Alzarri Joseph,BOWL,80;Gerald Coetzee,BOWL,80;Lungi Ngidi,BOWL,82;Maheesh Theekshana,BOWL,81;Fazalhaq Farooqi,BOWL,80;Azmatullah Omarzai,AR,81;Adil Rashid,BOWL,84;Rilee Rossouw,BAT,81;Rassie van der Dussen,BAT,83;Finn Allen,BAT,82;Evin Lewis,BAT,81;Shai Hope,WK,84;Tom Curran,AR,77;David Willey,AR,78;Sherfane Rutherford,AR,78;Romario Shepherd,AR,78;Jacob Bethell,AR,78;Mohammad Nabi,AR,80;Spencer Johnson,BOWL,78;Jason Behrendorff,BOWL,79;Akeal Hosein,BOWL,80;Kyle Jamieson,BOWL,80;Naveen-ul-Haq,BOWL,79;Mujeeb Ur Rahman,BOWL,81;Reece Topley,BOWL,79;Keshav Maharaj,BOWL,83;Tabraiz Shamsi,BOWL,82;Dushmantha Chameera,BOWL,78;Nuwan Thushara,BOWL,77;Chris Jordan,BOWL,79;Taskin Ahmed,BOWL,79;Reeza Hendricks,BAT,81;Pathum Nissanka,BAT,82;Kusal Mendis,WK,83;Tim Seifert,WK,80;Litton Das,WK,79;Alex Carey,WK,81;Kamindu Mendis,AR,81;Sean Abbott,AR,78;Obed McCoy,BOWL,75;Daniel Sams,AR,76;Liam Dawson,AR,76;Mitchell Owen,AR,75",
LEG:"Bipul Sharma,AR,74*;Anureet Singh,BOWL,74*;Y Venugopal Rao,BAT,76*;T Suman,BAT,74*;Pradeep Sangwan,BOWL,75*;Ishwar Pandey,BOWL,76*;Aditya Tare,WK,74*;Ashok Menaria,BAT,73*;Akshdeep Nath,AR,73*;R Sathish,BAT,74*;Ramesh Powar,BOWL,76*;Laxmi Ratan Shukla,AR,75*;Cheteshwar Pujara,BAT,80*;Graeme Smith,BAT,82*;James Hopes,AR,78*;Colin de Grandhomme,AR,78*;Jesse Ryder,BAT,78*;Farveez Maharoof,AR,77*;Hashim Amla,BAT,86*;Marlon Samuels,BAT,80*;Shaun Pollock,AR,86*;Parthiv Patel,WK,81*;Murali Vijay,BAT,83*;Kedar Jadhav,BAT,80*;Yusuf Pathan,AR,86*;Irfan Pathan,AR,85*;Pragyan Ojha,BOWL,84*;Munaf Patel,BOWL,82*;Praveen Kumar,BOWL,84*;RP Singh,BOWL,84*;Vinay Kumar,BOWL,82*;Ashok Dinda,BOWL,79*;Dhawal Kulkarni,BOWL,80*;S Sreesanth,BOWL,80*;L Balaji,BOWL,80*;Rahul Sharma,BOWL,78*;Iqbal Abdulla,BOWL,78*;Manoj Tiwary,BAT,79*;S Badrinath,BAT,80*;Naman Ojha,WK,79*;Rajat Bhatia,AR,77*;Stuart Binny,AR,79*;Siddharth Trivedi,BOWL,76*;Abhishek Nayar,AR,75*;Manvinder Bisla,WK,77*;Shreevats Goswami,WK,74*;Paul Valthaty,BAT,76*;Mohammad Kaif,BAT,78*;Shadab Jakati,BOWL,76*;Ajit Agarkar,BOWL,80*;Murali Kartik,BOWL,79*;Manpreet Gony,BOWL,75*;Unmukt Chand,BAT,73*;Swapnil Asnodkar,BAT,73*;Dwayne Smith,BAT,84*;Lendl Simmons,BAT,85*;Ross Taylor,BAT,85*;Kevin Pietersen,BAT,87*;Eoin Morgan,BAT,84*;Brad Hodge,BAT,82*;JP Duminy,AR,85*;Darren Sammy,AR,80*;Morne Morkel,BOWL,87*;Dirk Nannes,BOWL,82*;Doug Bollinger,BOWL,83*;Mitchell Johnson,BOWL,86*;James Faulkner,AR,83*;Nathan Coulter-Nile,BOWL,82*;Ben Cutting,AR,77*;Moises Henriques,AR,79*;George Bailey,BAT,80*;David Hussey,AR,82*;Cameron White,BAT,82*;Aaron Finch,BAT,85*;Chris Lynn,BAT,85*;Chris Morris,AR,85*;Imran Tahir,BOWL,87*;Daniel Vettori,BOWL,85*;Corey Anderson,AR,79*;Mitchell McClenaghan,BOWL,83*;Tillakaratne Dilshan,BAT,84*;Angelo Mathews,AR,82*;Thisara Perera,AR,80*;Ravi Bopara,AR,79*;Owais Shah,BAT,79*;Daniel Christian,AR,78*;Mark Boucher,WK,80*;Johan Botha,BOWL,79*;Dwaine Pretorius,AR,77*;Adam Milne,BOWL,78*;Ajantha Mendis,BOWL,81*;Nuwan Kulasekara,BOWL,80*;Adam Gilchrist,WK,88*;VVS Laxman,BAT,84*;Andrew Symonds,AR,88*;Herschelle Gibbs,BAT,83*;Brett Lee,BOWL,85*;Sourav Ganguly,BAT,84*;Shaun Tait,BOWL,84*;Ricky Ponting,BAT,87*;Mahela Jayawardene,BAT,86*;Kumar Sangakkara,WK,85*;Glenn McGrath,BOWL,85*;Zaheer Khan,BOWL,85*;Ashish Nehra,BOWL,82*;Amit Mishra,BOWL,82*;Albie Morkel,AR,82*;Sanath Jayasuriya,AR,86*;Digvesh Rathi,BOWL,80;Vignesh Puthur,BOWL,76;Ashwani Kumar,BOWL,77;Prince Yadav,BOWL,77;Kuldeep Sen,BOWL,76;M Siddharth,BOWL,75;Akash Singh,BOWL,74",
IPL26:"Eshan Malinga,BOWL,83;Allah Ghazanfar,BOWL,82;Auqib Dar,BOWL,81;Blessing Muzarabani,BOWL,81;Cooper Connolly,AR,83;Corbin Bosch,AR,82;Jamie Overton,AR,82;Prashant Veer,AR,81;Kartik Sharma,WK,81;Mangesh Yadav,AR,80"
};
const CR={}; /* v310 career players: per-slot batting/bowling skills (see setCareer) */
const P=[];Object.values(D).forEach(g=>g.split(";").forEach(t=>{const[a,b,c]=t.split(","),r0=parseInt(c),r=r0>=90||r0<80?r0:Math.min(91,r0+Math.round((r0-79)*.3));/* v576: the depth players are lifted closer to the stars (84->86, 86->88, 88->91), the 90+ icons stay where they are */P.push([a,b,r>=93?2:r>=90?1.5:r>=87?1.25:r>=84?1:r>=80?.75:r>=77?.5:r>=74?.3:.2,r,c.endsWith("*")?"L":""])}));
const OS=new Set("Eshan Malinga;Allah Ghazanfar;Blessing Muzarabani;Cooper Connolly;Corbin Bosch;Jamie Overton;Matthew Hayden;Michael Hussey;Dwayne Bravo;Faf du Plessis;Muttiah Muralitharan;Shane Watson;Matheesha Pathirana;Noor Ahmad;Kieron Pollard;Lasith Malinga;Quinton de Kock;Trent Boult;Tim David;Ryan Rickelton;AB de Villiers;Chris Gayle;Glenn Maxwell;Dale Steyn;Josh Hazlewood;Phil Salt;Jacques Kallis;Sunil Narine;Andre Russell;Brendon McCullum;Mitchell Starc;Shakib Al Hasan;Lockie Ferguson;David Warner;Anrich Nortje;Mitchell Marsh;Tristan Stubbs;Mustafizur Rahman;Jake Fraser-McGurk;Marcus Stoinis;Liam Livingstone;Sam Curran;Marco Jansen;Shaun Marsh;Jonny Bairstow;Jos Buttler;Shane Warne;Ben Stokes;Jofra Archer;Steve Smith;Wanindu Hasaranga;Shimron Hetmyer;Travis Head;Heinrich Klaasen;Pat Cummins;Kane Williamson;Aiden Markram;Rashid Khan;David Miller;Kagiso Rabada;Matthew Wade;Josh Little;Rahmanullah Gurbaz;Nicholas Pooran;Kyle Mayers;Mark Wood;Shamar Joseph;Adam Gilchrist;Andrew Symonds;Herschelle Gibbs;Brett Lee;Shaun Tait;Ricky Ponting;Mahela Jayawardene;Kumar Sangakkara;Glenn McGrath;Albie Morkel;Sanath Jayasuriya".split(";"));
const SPIN=new Set("Allah Ghazanfar;Cooper Connolly;Prashant Veer;Mangesh Yadav;Digvesh Rathi;Vignesh Puthur;M Siddharth;Bipul Sharma;Ramesh Powar;Kumar Kartikeya;Marlon Samuels;Yusuf Pathan;Pragyan Ojha;Pawan Negi;Rahul Sharma;Iqbal Abdulla;Shahbaz Nadeem;Murugan Ashwin;Jayant Yadav;Shahbaz Ahmed;Shadab Jakati;Murali Kartik;JP Duminy;David Hussey;Imran Tahir;Daniel Vettori;Johan Botha;Ajantha Mendis;R Ashwin;Yuzvendra Chahal;Kuldeep Yadav;Rashid Khan;Sunil Narine;Varun Chakravarthy;Ravindra Jadeja;Axar Patel;Muttiah Muralitharan;Harbhajan Singh;Anil Kumble;Shane Warne;Wanindu Hasaranga;Noor Ahmad;Ravi Bishnoi;Washington Sundar;Amit Mishra;Piyush Chawla;Shakib Al Hasan;Yuvraj Singh;Rahul Tewatia;Sanath Jayasuriya;Krunal Pandya;Glenn Maxwell;Liam Livingstone;Abhishek Sharma;Deepak Hooda;Krishnappa Gowtham;Riyan Parag".split(";"));
const YOUNG=new Set("Auqib Dar;Prashant Veer;Kartik Sharma;Mangesh Yadav;Cooper Connolly;Allah Ghazanfar;Eshan Malinga;Digvesh Rathi;Vignesh Puthur;Ashwani Kumar;Prince Yadav;Kuldeep Sen;M Siddharth;Akash Singh;Tilak Varma;Rinku Singh;Harshit Rana;Prithvi Shaw;Prabhsimran Singh;Yashasvi Jaiswal;Riyan Parag;Dhruv Jurel;Abhishek Sharma;Nitish Kumar Reddy;Umran Malik;Sai Sudharsan;Mayank Yadav;Ravi Bishnoi;Mohsin Khan;Ayush Badoni;Kumar Kartikeya;Mukesh Choudhary;Akash Deep;Yash Thakur;Priyansh Arya;Vaibhav Suryavanshi;Ashutosh Sharma;Nehal Wadhera;Angkrish Raghuvanshi;Abdul Samad;Sameer Rizvi;Shubham Dubey;Atharva Taide;Ramandeep Singh;Naman Dhir;Harpreet Brar;Arshad Khan;Vipraj Nigam;Ajay Mandal;Abhishek Porel;Anuj Rawat;Robin Minz;Kumar Kushagra;Yash Dayal;Tushar Deshpande;Suyash Sharma;Rahul Chahar;Vaibhav Arora;Anshul Kamboj;Shivam Mavi;Vijaykumar Vyshak;Mayank Markande;Akash Madhwal;Kartik Tyagi;Chetan Sakariya;Rasikh Salam;Simarjeet Singh;Yudhvir Singh;Gurnoor Brar;Kamlesh Nagarkoti;Ishan Porel;Devdutt Padikkal;Washington Sundar;Sarfaraz Khan;Matheesha Pathirana;Noor Ahmad;Tristan Stubbs;Jake Fraser-McGurk;Sam Curran;Marco Jansen;Rahmanullah Gurbaz;Shamar Joseph;Cameron Green;Harry Brook;Rachin Ravindra;Will Jacks;Dewald Brevis;Gerald Coetzee;Maheesh Theekshana;Fazalhaq Farooqi;Azmatullah Omarzai;Jacob Bethell;Spencer Johnson;Naveen-ul-Haq;Mujeeb Ur Rahman;Nuwan Thushara;Pathum Nissanka;Kamindu Mendis;Mitchell Owen;Ryan Rickelton;Sherfane Rutherford".split(";"));
const OPEN=new Set("Graeme Smith;Jesse Ryder;Hashim Amla;Parthiv Patel;Murali Vijay;Manvinder Bisla;Paul Valthaty;Unmukt Chand;Swapnil Asnodkar;Dwayne Smith;Lendl Simmons;Aaron Finch;Chris Lynn;Tillakaratne Dilshan;Rohit Sharma;Virat Kohli;Chris Gayle;David Warner;Virender Sehwag;Shikhar Dhawan;Gautam Gambhir;Shubman Gill;Yashasvi Jaiswal;Ruturaj Gaikwad;Faf du Plessis;Travis Head;Abhishek Sharma;Quinton de Kock;Jos Buttler;Phil Salt;Sunil Narine;Matthew Hayden;Adam Gilchrist;Michael Hussey;Brendon McCullum;Sachin Tendulkar;Sanath Jayasuriya;Ishan Kishan;Ryan Rickelton;Jake Fraser-McGurk;Prithvi Shaw;Devdutt Padikkal;Mayank Agarwal;Prabhsimran Singh;Jonny Bairstow;Rahmanullah Gurbaz;Sai Sudharsan;Robin Uthappa;Herschelle Gibbs;Shane Watson;Mahela Jayawardene;KL Rahul;Sanju Samson;Sourav Ganguly".split(";"));
const TEAMS=["CSK","MI","RCB","KKR","DC","PBKS","RR","SRH","GT","LSG"],TC={CSK:"#e6a800",MI:"#1b6fd6",RCB:"#c8102e",KKR:"#4b2a7b",DC:"#1a4a9e",PBKS:"#d71920",RR:"#d6458f",SRH:"#f26522",GT:"#1c2c4f",LSG:"#00a6b8"};
const _OVN=["Graeme Smith","James Hopes","Colin de Grandhomme","Jesse Ryder","Farveez Maharoof","Hashim Amla","Marlon Samuels","Shaun Pollock","Dwayne Smith","Lendl Simmons","Ross Taylor","Kevin Pietersen","Eoin Morgan","Brad Hodge","JP Duminy","Darren Sammy","Morne Morkel","Dirk Nannes","Doug Bollinger","Mitchell Johnson","James Faulkner","Nathan Coulter-Nile","Andrew Tye","Ben Cutting","Moises Henriques","George Bailey","David Hussey","Cameron White","Aaron Finch","Chris Lynn","Chris Morris","Sam Billings","Imran Tahir","Wayne Parnell","Chris Woakes","Daniel Vettori","Corey Anderson","Mitchell McClenaghan","Tillakaratne Dilshan","Angelo Mathews","Thisara Perera","Ravi Bopara","Owais Shah","Daniel Christian","Mark Boucher","Johan Botha","Dwaine Pretorius","Adam Milne","Jhye Richardson","Ajantha Mendis","Nuwan Kulasekara","Cameron Green", "Harry Brook", "Devon Conway", "Rachin Ravindra", "Daryl Mitchell", "Moeen Ali", "Will Jacks", "Glenn Phillips", "Dewald Brevis", "Adam Zampa", "Tim Southee", "Matt Henry", "Mitchell Santner", "Jason Holder", "Jason Roy", "Josh Inglis", "Rovman Powell", "Nathan Ellis", "Alzarri Joseph", "Gerald Coetzee", "Lungi Ngidi", "Maheesh Theekshana", "Fazalhaq Farooqi", "Azmatullah Omarzai", "Adil Rashid", "Rilee Rossouw", "Rassie van der Dussen", "Finn Allen", "Evin Lewis", "Shai Hope", "Tom Curran", "David Willey", "Sherfane Rutherford", "Romario Shepherd", "Jacob Bethell", "Mohammad Nabi", "Spencer Johnson", "Jason Behrendorff", "Akeal Hosein", "Kyle Jamieson", "Naveen-ul-Haq", "Mujeeb Ur Rahman", "Reece Topley", "Keshav Maharaj", "Tabraiz Shamsi", "Dushmantha Chameera", "Nuwan Thushara", "Chris Jordan", "Taskin Ahmed", "Reeza Hendricks", "Pathum Nissanka", "Kusal Mendis", "Tim Seifert", "Litton Das", "Alex Carey", "Kamindu Mendis", "Sean Abbott", "Obed McCoy", "Daniel Sams", "Liam Dawson", "Mitchell Owen"],_SP=["Rahul Chahar", "Harpreet Brar", "Shreyas Gopal", "Mayank Markande", "Karn Sharma", "Suyash Sharma", "Sai Kishore", "Mitchell Santner", "Adam Zampa", "Moeen Ali", "Keshav Maharaj", "Tabraiz Shamsi", "Maheesh Theekshana", "Mujeeb Ur Rahman", "Mohammad Nabi", "Adil Rashid", "Ajay Mandal", "Lalit Yadav", "Rachin Ravindra", "Will Jacks", "Kamindu Mendis", "Vipraj Nigam", "Liam Dawson"],_OP=["Devon Conway", "Jason Roy", "Finn Allen", "Pathum Nissanka", "Priyansh Arya", "Vaibhav Suryavanshi", "Evin Lewis", "Tim Seifert", "Abhishek Porel", "Kusal Mendis", "Litton Das", "Karun Nair"];_OVN.forEach(n=>OS.add(n));_SP.forEach(n=>SPIN.add(n));_OP.forEach(n=>OPEN.add(n));
const bt=p=>p[1]==="BOWL"||p[1]==="AR"?(SPIN.has(p[0])?"Spin":"Pace"):"";
// Official Real-Life BCCI / IPL Mega Auction Set Structure:
// 1) Marquee Sets: M1 (Top 8 icons), M2 (Next 8 icons)
// 2) Capped Role Sets (Round r): BA{r} (Capped Batters) -> AL{r} (Capped All-Rounders) -> WK{r} (Capped Wicketkeepers) -> FA{r} (Capped Fast Bowlers) -> SP{r} (Capped Spinners)
// 3) Uncapped Role Sets (Round r): UBA{r} -> UAL{r} -> UWK{r} -> UFA{r} -> USP{r}
// 4) Final Accelerated Pool (Base ₹20 L depth players)
const _INIT_FIXES={"Hardik Pandya":[2,90],"Andre Russell":[2,91],"Ravindra Jadeja":[2,90],"Sunil Narine":[2,90],"Rishabh Pant":[2,90],"Nicholas Pooran":[2,89],"KL Rahul":[2,89],"Shubman Gill":[2,89],"Shreyas Iyer":[2,88],"Mitchell Starc":[2,89],"Pat Cummins":[2,89],"Josh Hazlewood":[2,88],"Trent Boult":[2,89],"Yuzvendra Chahal":[2,89],"Dwayne Bravo":[1.5,89],"Kieron Pollard":[1.5,89],"Shane Watson":[1.5,89],"Jacques Kallis":[1.5,89],"Muttiah Muralitharan":[1.5,89],"Glenn McGrath":[1.5,89],"Shaun Pollock":[1.5,88],"Kumar Sangakkara":[1.5,88],"Shikhar Dhawan":[1.5,88],"Bhuvneshwar Kumar":[1.5,88],"Mohammed Shami":[1.5,88],"Kuldeep Yadav":[1.5,88],"Arshdeep Singh":[1.5,88],"Axar Patel":[1.5,88],"Ben Stokes":[1.5,87],"Faf du Plessis":[1.25,87],"Gautam Gambhir":[1.25,87],"Zaheer Khan":[1.25,87],"Brett Lee":[1.25,87],"R Ashwin":[1.25,87],"Matheesha Pathirana":[1.25,87],"Cameron Green":[1.25,86],"Devon Conway":[1,86],"Harshal Patel":[1,85],"T Natarajan":[1,85],"Marco Jansen":[1,84],"Noor Ahmad":[1,84],"Prasidh Krishna":[1,84],"Harshit Rana":[0.75,83]};P.forEach(p=>{const fx=_INIT_FIXES[p[0]];if(fx){p[2]=fx[0];p[3]=fx[1];}});
const _byAuctionRank = P.map((p, i) => i).sort((a, b) => P[b][3] - P[a][3] || P[b][2] - P[a][2] || a - b);
const MQ = new Set(_byAuctionRank.slice(0, 16));
const isUncappedPlayer = i => P[i][2] <= 0.30 || (YOUNG && YOUNG.has(P[i][0]) && P[i][2] <= 0.50 && P[i][3] <= 80);

function _buildCanonicalIPLSets(rank576) {
  const R576 = rank576 || _byAuctionRank;
  const m1 = R576.slice(0, 8);
  const m2 = R576.slice(8, 16);
  const rest = R576.slice(16);
  const pool20 = rest.filter(i => P[i][2] <= 0.20);
  const mainRest = rest.filter(i => P[i][2] > 0.20);
  const cap = mainRest.filter(i => !isUncappedPlayer(i));
  const unc = mainRest.filter(i => isUncappedPlayer(i));

  const splitRoles = list => ({
    BA: list.filter(i => P[i][1] === "BAT"),
    AL: list.filter(i => P[i][1] === "AR"),
    WK: list.filter(i => P[i][1] === "WK"),
    FA: list.filter(i => P[i][1] === "BOWL" && !SPIN.has(P[i][0])),
    SP: list.filter(i => P[i][1] === "BOWL" && SPIN.has(P[i][0]))
  });
  const capR = splitRoles(cap);
  const uncR = splitRoles(unc);

  const chunk = (arr, sz) => {
    const out = [];
    for (let k = 0; k < arr.length; k += sz) out.push(arr.slice(k, k + sz));
    return out;
  };
  const capChunks = {
    BA: chunk(capR.BA, 8),
    AL: chunk(capR.AL, 8),
    WK: chunk(capR.WK, 7),
    FA: chunk(capR.FA, 8),
    SP: chunk(capR.SP, 7)
  };
  const uncChunks = {
    BA: chunk(uncR.BA, 7),
    AL: chunk(uncR.AL, 7),
    WK: chunk(uncR.WK, 5),
    FA: chunk(uncR.FA, 8),
    SP: chunk(uncR.SP, 5)
  };

  const ROLE_TITLE = {
    BA: "Batters",
    AL: "All-Rounders",
    WK: "Wicketkeepers",
    FA: "Fast Bowlers",
    SP: "Spinners"
  };

  const sets = [];
  let setNo = 1;
  const pushSet = (code, title, players) => {
    if (!players || !players.length) return;
    const label = `Set ${setNo} · ${title} (${code})`;
    sets.push({ setNo, code, title, label, players });
    setNo++;
  };

  pushSet("M1", "Marquee Set 1", m1);
  pushSet("M2", "Marquee Set 2", m2);

  const maxRounds = Math.max(
    capChunks.BA.length, capChunks.AL.length, capChunks.WK.length, capChunks.FA.length, capChunks.SP.length,
    uncChunks.BA.length, uncChunks.AL.length, uncChunks.WK.length, uncChunks.FA.length, uncChunks.SP.length
  );

  for (let r = 0; r < maxRounds; r++) {
    for (const rk of ["BA", "AL", "WK", "FA", "SP"]) {
      if (capChunks[rk][r] && capChunks[rk][r].length) {
        pushSet(`${rk}${r + 1}`, `Capped ${ROLE_TITLE[rk]} ${r + 1}`, capChunks[rk][r]);
      }
    }
    for (const rk of ["BA", "AL", "WK", "FA", "SP"]) {
      if (uncChunks[rk][r] && uncChunks[rk][r].length) {
        pushSet(`U${rk}${r + 1}`, `Uncapped ${ROLE_TITLE[rk]} ${r + 1}`, uncChunks[rk][r]);
      }
    }
  }

  if (pool20.length) {
    sets.push({
      setNo,
      code: "ACC",
      title: "Accelerated Pool · Base ₹20 L",
      label: `Set ${setNo} · Accelerated Pool (Base ₹20 L)`,
      players: pool20
    });
  }

  const meta = new Array(P.length);
  for (const st of sets) {
    for (const idx of st.players) {
      meta[idx] = { setNo: st.setNo, code: st.code, title: st.title, label: st.label };
    }
  }
  return { sets, meta };
}

const _IPL_DATA = _buildCanonicalIPLSets();
const IPL_SETS = _IPL_DATA.sets;
const IPL_SET_META = _IPL_DATA.meta;
const so = i => (IPL_SET_META[i] ? IPL_SET_META[i].setNo : 99);
const setName = i => (IPL_SET_META[i] ? IPL_SET_META[i].label : "Auction Pool");
const setCode = i => (IPL_SET_META[i] ? IPL_SET_META[i].code : "POOL");
function buildIPLAuctionOrder(shuf, avail) {
  const sFn = typeof shuf === "function" ? shuf : (arr => arr.slice().sort(() => Math.random() - 0.5));
  const order = [], sl = [];
  /* v576 fresh pool: the sets (and the marquee) are rebuilt from this season's registered players */
  const SETS576 = avail && avail.size ? _buildCanonicalIPLSets(_byAuctionRank.filter(i => avail.has(i))).sets : IPL_SETS;
  for (const st of SETS576) {
    const drawn = sFn(st.players.slice());
    for (const idx of drawn) {
      order.push(idx);
      sl.push(st.label);
    }
  }
  return { order, sl };
}
const STATS={"Digvesh Rathi": [14, 2, 14], "Vignesh Puthur": [10, 4, 11], "Ashwani Kumar": [11, 8, 15], "Prince Yadav": [16, 12, 18], "Kuldeep Sen": [15, 5, 16], "M Siddharth": [10, 4, 8], "Akash Singh": [12, 6, 12], "Eshan Malinga": [15, 10, 20], "Allah Ghazanfar": [14, 15, 15], "Auqib Dar": [10, 20, 12], "Blessing Muzarabani": [12, 8, 16], "Cooper Connolly": [14, 491, 6], "Corbin Bosch": [10, 150, 12], "Jamie Overton": [10, 110, 14], "Prashant Veer": [12, 260, 10], "Kartik Sharma": [12, 290, 0], "Mangesh Yadav": [10, 120, 11], "Bipul Sharma": [33, 187, 17], "Anureet Singh": [22, 0, 19], "Y Venugopal Rao": [65, 985, 5], "T Suman": [39, 676, 0], "Pradeep Sangwan": [42, 0, 35], "Ishwar Pandey": [25, 0, 18], "Aditya Tare": [35, 341, 0], "Ashok Menaria": [21, 281, 3], "Akshdeep Nath": [26, 232, 3], "R Sathish": [46, 615, 0], "Ramesh Powar": [27, 0, 20], "Laxmi Ratan Shukla": [46, 425, 16], "Cheteshwar Pujara": [30, 390, 0], "Sheldon Jackson": [30, 500, 0], "Abhinav Manohar": [25, 450, 0], "Kumar Kartikeya": [20, 20, 18], "Mukesh Choudhary": [20, 20, 18], "Graeme Smith": [29, 739, 0], "James Hopes": [21, 417, 14], "Colin de Grandhomme": [25, 303, 6], "Jesse Ryder": [29, 604, 0], "Farveez Maharoof": [20, 177, 27], "Hashim Amla": [16, 577, 0], "Marlon Samuels": [15, 236, 5], "Shaun Pollock": [13, 147, 11], "Parthiv Patel": [139, 2848, 0], "Murali Vijay": [106, 2619, 0], "Kedar Jadhav": [95, 1208, 2], "Yusuf Pathan": [174, 3204, 42], "Irfan Pathan": [103, 1139, 80], "Pragyan Ojha": [92, 0, 89], "Munaf Patel": [63, 0, 74], "Praveen Kumar": [119, 0, 90], "RP Singh": [82, 0, 90], "Vinay Kumar": [105, 0, 105], "Ashok Dinda": [78, 0, 69], "Dhawal Kulkarni": [92, 0, 86], "S Sreesanth": [44, 0, 40], "L Balaji": [73, 0, 76], "Pawan Negi": [50, 365, 34], "Rahul Sharma": [44, 0, 40], "Iqbal Abdulla": [49, 0, 40], "Shahbaz Nadeem": [72, 0, 48], "Murugan Ashwin": [44, 0, 35], "Jayant Yadav": [20, 40, 8], "Saurabh Tiwary": [93, 1494, 0], "Manoj Tiwary": [98, 1695, 0], "S Badrinath": [95, 1441, 0], "Naman Ojha": [113, 1554, 0], "Gurkeerat Singh Mann": [41, 511, 0], "Rajat Bhatia": [95, 342, 71], "Stuart Binny": [95, 880, 22], "Rishi Dhawan": [39, 210, 25], "Shahbaz Ahmed": [50, 500, 20], "Mahipal Lomror": [40, 527, 0], "Akash Deep": [20, 30, 15], "Barinder Sran": [24, 0, 18], "Ankit Rajpoot": [23, 0, 24], "Basil Thampi": [25, 0, 22], "Siddharth Trivedi": [76, 0, 65], "Abhishek Nayar": [60, 672, 10], "Manvinder Bisla": [39, 798, 0], "Shreevats Goswami": [31, 293, 0], "Paul Valthaty": [23, 505, 0], "Mohammad Kaif": [29, 259, 0], "Shadab Jakati": [59, 0, 47], "Ajit Agarkar": [42, 0, 29], "Murali Kartik": [56, 0, 31], "Manpreet Gony": [44, 0, 37], "Yash Thakur": [21, 0, 25], "Unmukt Chand": [21, 300, 0], "Swapnil Asnodkar": [20, 423, 0], "Dwayne Smith": [91, 2385, 9], "Lendl Simmons": [29, 1079, 0], "Ross Taylor": [55, 1017, 0], "Kevin Pietersen": [36, 1001, 7], "Eoin Morgan": [83, 1405, 0], "Brad Hodge": [66, 1400, 17], "JP Duminy": [83, 2029, 23], "Darren Sammy": [22, 295, 11], "Morne Morkel": [70, 0, 77], "Dirk Nannes": [29, 0, 31], "Doug Bollinger": [27, 0, 37], "Mitchell Johnson": [54, 0, 61], "James Faulkner": [60, 527, 59], "Nathan Coulter-Nile": [38, 0, 48], "Andrew Tye": [27, 0, 40], "Ben Cutting": [21, 238, 10], "Moises Henriques": [62, 1000, 17], "George Bailey": [40, 663, 0], "David Hussey": [64, 1322, 6], "Cameron White": [47, 954, 0], "Aaron Finch": [92, 2091, 0], "Chris Lynn": [42, 1329, 0], "Chris Morris": [81, 618, 95], "Sam Billings": [30, 503, 0], "Imran Tahir": [59, 0, 82], "Wayne Parnell": [33, 0, 26], "Chris Woakes": [21, 0, 30], "Daniel Vettori": [34, 0, 28], "Corey Anderson": [31, 538, 7], "Mitchell McClenaghan": [56, 0, 71], "Tillakaratne Dilshan": [51, 1153, 5], "Angelo Mathews": [49, 724, 27], "Thisara Perera": [37, 422, 31], "Ravi Bopara": [24, 531, 15], "Owais Shah": [23, 506, 0], "Daniel Christian": [49, 460, 38], "Mark Boucher": [31, 394, 0], "Johan Botha": [28, 0, 19], "Dwaine Pretorius": [20, 100, 15], "Adam Milne": [20, 0, 16], "Jhye Richardson": [15, 0, 13], "Ajantha Mendis": [25, 0, 19], "Nuwan Kulasekara": [22, 0, 15], "Shardul Thakur": [105, 330, 107], "Harshal Patel": [120, 170, 150], "Nitish Rana": [115, 2700, 0], "Rahul Tripathi": [95, 2100, 0], "Karun Nair": [80, 1500, 0], "Sarfaraz Khan": [50, 590, 0], "Priyansh Arya": [10, 300, 0], "Vaibhav Suryavanshi": [10, 250, 0], "Ashutosh Sharma": [20, 330, 0], "Shahrukh Khan": [50, 550, 0], "Nehal Wadhera": [25, 500, 0], "Angkrish Raghuvanshi": [25, 600, 0], "Abdul Samad": [50, 500, 0], "Sameer Rizvi": [15, 250, 0], "Shubham Dubey": [10, 150, 0], "Atharva Taide": [15, 200, 0], "Manan Vohra": [35, 500, 0], "Mandeep Singh": [110, 1700, 0], "Ramandeep Singh": [25, 280, 5], "Naman Dhir": [20, 300, 0], "Vijay Shankar": [65, 900, 9], "Harpreet Brar": [40, 300, 25], "Lalit Yadav": [45, 400, 12], "Arshad Khan": [15, 100, 10], "Vipraj Nigam": [10, 100, 10], "Ajay Mandal": [10, 100, 6], "Jitesh Sharma": [45, 900, 0], "Abhishek Porel": [30, 500, 0], "KS Bharat": [25, 330, 0], "Anuj Rawat": [35, 500, 0], "Robin Minz": [10, 200, 0], "Kumar Kushagra": [10, 120, 0], "Vishnu Vinod": [10, 100, 0], "Mukesh Kumar": [40, 10, 38], "Khaleel Ahmed": [70, 10, 80], "Umesh Yadav": [150, 150, 135], "Yash Dayal": [35, 5, 40], "Sai Kishore": [30, 5, 32], "Tushar Deshpande": [45, 5, 50], "Suyash Sharma": [35, 0, 38], "Rahul Chahar": [70, 10, 75], "Ishant Sharma": [110, 40, 90], "Vaibhav Arora": [30, 5, 30], "Anshul Kamboj": [15, 5, 15], "Shivam Mavi": [35, 10, 35], "Vijaykumar Vyshak": [30, 5, 32], "Navdeep Saini": [35, 10, 35], "Mayank Markande": [40, 10, 38], "Akash Madhwal": [30, 5, 32], "Kartik Tyagi": [25, 5, 20], "Chetan Sakariya": [20, 5, 20], "Shreyas Gopal": [50, 150, 35], "Karn Sharma": [80, 100, 70], "Rasikh Salam": [20, 5, 18], "Simarjeet Singh": [20, 5, 20], "Yudhvir Singh": [15, 5, 15], "Gurnoor Brar": [10, 0, 10], "Kamlesh Nagarkoti": [15, 5, 8], "Siddharth Kaul": [55, 5, 55], "Ishan Porel": [12, 0, 10], "Cameron Green": [29, 700, 16], "Harry Brook": [11, 200, 0], "Devon Conway": [35, 1100, 0], "Rachin Ravindra": [24, 500, 6], "Daryl Mitchell": [30, 700, 5], "Moeen Ali": [67, 1160, 35], "Will Jacks": [15, 500, 6], "Glenn Phillips": [25, 500, 0], "Dewald Brevis": [10, 230, 0], "Adam Zampa": [15, 5, 15], "Tim Southee": [55, 10, 54], "Matt Henry": [10, 0, 12], "Mitchell Santner": [60, 250, 50], "Jason Holder": [35, 260, 40], "Jason Roy": [32, 900, 0], "Josh Inglis": [10, 250, 0], "Rovman Powell": [35, 600, 0], "Nathan Ellis": [14, 0, 15], "Alzarri Joseph": [25, 40, 25], "Gerald Coetzee": [15, 30, 17], "Lungi Ngidi": [25, 10, 30], "Maheesh Theekshana": [28, 5, 30], "Fazalhaq Farooqi": [10, 0, 12], "Azmatullah Omarzai": [15, 200, 12], "Adil Rashid": [30, 10, 35], "Rilee Rossouw": [30, 700, 0], "Rassie van der Dussen": [10, 270, 0], "Finn Allen": [12, 200, 0], "Evin Lewis": [25, 600, 0], "Shai Hope": [10, 300, 0], "Tom Curran": [25, 150, 25], "David Willey": [17, 100, 15], "Sherfane Rutherford": [25, 350, 0], "Romario Shepherd": [20, 200, 18], "Jacob Bethell": [10, 200, 2], "Mohammad Nabi": [17, 130, 10], "Spencer Johnson": [10, 0, 10], "Jason Behrendorff": [25, 5, 28], "Akeal Hosein": [15, 20, 15], "Kyle Jamieson": [10, 5, 9], "Naveen-ul-Haq": [15, 5, 17], "Mujeeb Ur Rahman": [20, 10, 18], "Reece Topley": [12, 0, 12], "Keshav Maharaj": [10, 5, 8], "Tabraiz Shamsi": [8, 0, 8], "Dushmantha Chameera": [15, 5, 15], "Nuwan Thushara": [10, 0, 9], "Chris Jordan": [28, 40, 27], "Taskin Ahmed": [6, 0, 5], "Reeza Hendricks": [10, 300, 0], "Pathum Nissanka": [5, 100, 0], "Kusal Mendis": [8, 180, 0], "Tim Seifert": [8, 150, 0], "Litton Das": [5, 100, 0], "Alex Carey": [10, 200, 0], "Kamindu Mendis": [5, 80, 2], "Sean Abbott": [20, 100, 20], "Obed McCoy": [13, 0, 16], "Daniel Sams": [15, 60, 12], "Liam Dawson": [8, 60, 5], "Mitchell Owen": [6, 150, 3],"MS Dhoni":[264,5250,0],"Ruturaj Gaikwad":[66,2380,0],"Ravindra Jadeja":[240,2960,160],"Suresh Raina":[205,5528,25],"Matthew Hayden":[32,1100,0],"Michael Hussey":[59,1980,0],"Dwayne Bravo":[161,1560,183],"Faf du Plessis":[145,4570,0],"Shivam Dube":[70,1350,5],"Deepak Chahar":[81,100,77],"R Ashwin":[212,800,180],"Muttiah Muralitharan":[66,25,63],"Shane Watson":[145,3880,92],"Ambati Rayudu":[204,4330,0],"Matheesha Pathirana":[20,0,35],"Noor Ahmad":[26,0,30],"Rohit Sharma":[257,6630,15],"Jasprit Bumrah":[133,50,165],"Suryakumar Yadav":[150,3600,0],"Hardik Pandya":[137,2500,64],"Kieron Pollard":[189,3412,69],"Lasith Malinga":[122,40,170],"Sachin Tendulkar":[78,2334,0],"Harbhajan Singh":[163,833,150],"Ishan Kishan":[105,2644,0],"Quinton de Kock":[107,3157,0],"Trent Boult":[105,20,121],"Tilak Varma":[45,1170,0],"Krunal Pandya":[127,1400,76],"Tim David":[50,840,0],"Ryan Rickelton":[20,500,0],"Virat Kohli":[252,8000,4],"AB de Villiers":[184,5162,0],"Chris Gayle":[142,4965,20],"Yuzvendra Chahal":[160,70,205],"Glenn Maxwell":[134,2800,30],"Mohammed Siraj":[93,30,93],"Rajat Patidar":[27,800,0],"Anil Kumble":[42,10,45],"Dale Steyn":[95,60,97],"Josh Hazlewood":[40,0,50],"Phil Salt":[25,780,0],"Devdutt Padikkal":[85,2000,0],"Jacques Kallis":[98,2427,65],"Rahul Dravid":[89,2174,0],"Bhuvneshwar Kumar":[176,300,181],"Dinesh Karthik":[257,4842,0],"Sunil Narine":[177,1500,180],"Andre Russell":[140,2500,115],"Gautam Gambhir":[154,4217,0],"Rinku Singh":[46,900,0],"Varun Chakravarthy":[70,5,80],"Venkatesh Iyer":[50,1000,3],"Shreyas Iyer":[115,3100,0],"Robin Uthappa":[205,4952,0],"Brendon McCullum":[109,2880,0],"Mitchell Starc":[31,5,38],"Shakib Al Hasan":[71,793,63],"Ajinkya Rahane":[185,4700,0],"Lockie Ferguson":[40,5,45],"Harshit Rana":[20,5,25],"Rishabh Pant":[111,3284,0],"Virender Sehwag":[104,2728,0],"David Warner":[184,6565,0],"Axar Patel":[150,1600,100],"Kuldeep Yadav":[80,10,87],"Anrich Nortje":[25,0,28],"KL Rahul":[132,4683,0],"Prithvi Shaw":[70,1900,0],"Shikhar Dhawan":[222,6769,0],"Mitchell Marsh":[40,1000,12],"Tristan Stubbs":[35,800,0],"Mustafizur Rahman":[55,10,57],"Jake Fraser-McGurk":[9,330,0],"Arshdeep Singh":[85,10,100],"Yuvraj Singh":[132,2750,36],"Marcus Stoinis":[90,1600,30],"Liam Livingstone":[50,1200,15],"Sam Curran":[60,1000,50],"Prabhsimran Singh":[40,900,0],"Marco Jansen":[15,100,10],"Shaun Marsh":[71,2477,0],"Jonny Bairstow":[50,1400,0],"Mayank Agarwal":[120,2700,0],"Shashank Singh":[30,700,0],"Piyush Chawla":[190,300,192],"Sanju Samson":[170,4500,0],"Jos Buttler":[107,3500,0],"Yashasvi Jaiswal":[60,1950,0],"Shane Warne":[55,200,57],"Ben Stokes":[43,935,28],"Riyan Parag":[90,1700,0],"Dhruv Jurel":[25,300,0],"Jofra Archer":[40,70,48],"Sandeep Sharma":[120,20,140],"Steve Smith":[103,2400,0],"Wanindu Hasaranga":[30,50,35],"Shimron Hetmyer":[80,1500,0],"Rahul Tewatia":[100,1000,25],"Travis Head":[15,600,0],"Heinrich Klaasen":[33,1000,0],"Abhishek Sharma":[50,1200,5],"Pat Cummins":[70,550,70],"Kane Williamson":[76,2100,0],"Aiden Markram":[45,1000,0],"T Natarajan":[60,5,70],"Nitish Kumar Reddy":[25,400,3],"Jaydev Unadkat":[110,150,100],"Washington Sundar":[65,300,40],"Umran Malik":[27,15,30],"Manish Pandey":[170,3800,0],"Shubman Gill":[100,3100,0],"Rashid Khan":[120,500,150],"Mohammed Shami":[110,50,127],"Sai Sudharsan":[30,1000,0],"David Miller":[130,3100,0],"Prasidh Krishna":[50,0,60],"Kagiso Rabada":[70,200,110],"Wriddhiman Saha":[170,2900,0],"Matthew Wade":[10,150,0],"Mohit Sharma":[90,20,100],"Josh Little":[20,0,25],"Rahmanullah Gurbaz":[20,350,0],"Nicholas Pooran":[90,2300,0],"Mayank Yadav":[5,0,7],"Ravi Bishnoi":[70,10,75],"Avesh Khan":[62,10,75],"Mohsin Khan":[20,5,26],"Ayush Badoni":[45,800,0],"Deepak Hooda":[110,1500,3],"Kyle Mayers":[20,500,3],"Mark Wood":[15,10,20],"Shamar Joseph":[2,0,2],"Krishnappa Gowtham":[60,300,50],"Adam Gilchrist":[80,2069,0],"VVS Laxman":[20,300,0],"Andrew Symonds":[39,974,20],"Herschelle Gibbs":[36,886,0],"Brett Lee":[38,50,45],"Sourav Ganguly":[59,1349,0],"Shaun Tait":[20,0,26],"Ricky Ponting":[14,400,0],"Mahela Jayawardene":[90,2400,0],"Kumar Sangakkara":[70,1700,0],"Glenn McGrath":[14,0,12],"Zaheer Khan":[100,100,102],"Ashish Nehra":[88,20,106],"Amit Mishra":[160,300,174],"Albie Morkel":[90,1000,45],"Sanath Jayasuriya":[30,700,5]};
const FR={};{let n=0;for(const[k,g]of Object.entries(D)){const c=g.split(";").length;FR[k]=Array.from({length:c},(_,j)=>n+j);n+=c}}

/* ---- styles: who bats left, how each bowls and stands, and how good a fielder he is (real players by hand, the rest from a stable hash) ---- */
const LH=new Set("Gayle;Chris Gayle;David Warner;Gautam Gambhir;Shikhar Dhawan;Yuvraj Singh;Suresh Raina;Matthew Hayden;Michael Hussey;Ravindra Jadeja;Rishabh Pant;Ishan Kishan;Yashasvi Jaiswal;Sai Sudharsan;Rinku Singh;Shivam Dube;Sam Curran;Travis Head;Quinton de Kock;Nicholas Pooran;Tilak Varma;Abhishek Sharma;Axar Patel;Sunil Narine;Trent Boult;Mitchell Starc;Arshdeep Singh;T Natarajan;Mustafizur Rahman;Khaleel Ahmed;Kuldeep Yadav;Jaydev Unadkat;Ashish Nehra;Zaheer Khan;Sourav Ganguly;Adam Gilchrist;Kumar Sangakkara;Sanath Jayasuriya;Ben Stokes;David Miller;Shimron Hetmyer;Devon Conway;Rachin Ravindra;Moeen Ali;Devdutt Padikkal;Nitish Rana;Venkatesh Iyer;Washington Sundar;Krunal Pandya;Rahul Tewatia;Ryan Rickelton;Eoin Morgan;JP Duminy;Graeme Smith;Shaun Marsh;Parthiv Patel;Irfan Pathan;Jesse Ryder;Corey Anderson;James Faulkner;Daniel Vettori;Mitchell Johnson;Doug Bollinger;Dirk Nannes;Mitchell McClenaghan;Mitchell Santner;Marco Jansen;Josh Little;Mohsin Khan;Harpreet Brar;Shahbaz Ahmed;Mahipal Lomror;Abhishek Porel;Nehal Wadhera;Priyansh Arya;Vaibhav Suryavanshi;Rilee Rossouw;Evin Lewis;Sherfane Rutherford;Jacob Bethell;Alex Carey;Kamindu Mendis;David Willey;Daniel Sams;Spencer Johnson;Reece Topley;Obed McCoy;Wayne Parnell;Noor Ahmad;Sai Kishore;Tabraiz Shamsi;Keshav Maharaj;Shakib Al Hasan;Akeal Hosein;Lalit Yadav;Bipul Sharma;Pawan Negi;Shahbaz Nadeem;Pragyan Ojha;RP Singh;Pradeep Sangwan;Barinder Sran;Saurabh Tiwary;Mukesh Choudhary;Chetan Sakariya;Arshad Khan;Swapnil Asnodkar;Ashok Menaria;Shadab Jakati;Murali Kartik;Iqbal Abdulla;Albie Morkel".split(";"));
const ACT={"Lasith Malinga":"sling","Matheesha Pathirana":"sling","Nuwan Thushara":"sling","Shaun Tait":"sling","Mitchell Johnson":"sling","Jasprit Bumrah":"jerk","Mitchell Starc":"high","Brett Lee":"leap","Glenn McGrath":"high","Dale Steyn":"leap","Mohammed Siraj":"high","Trent Boult":"high","Mohammed Shami":"pause","Pat Cummins":"high","Kagiso Rabada":"high","Josh Hazlewood":"high","Jofra Archer":"high","Anrich Nortje":"high","Mark Wood":"leap","Mayank Yadav":"leap","Morne Morkel":"high","Arshdeep Singh":"high","Irfan Pathan":"high","Shaun Pollock":"high","Zaheer Khan":"high","Ishant Sharma":"high","Marco Jansen":"high","Kyle Jamieson":"high","Lockie Ferguson":"leap","Umran Malik":"leap","Gerald Coetzee":"high","Alzarri Joseph":"high","Shamar Joseph":"high","Spencer Johnson":"high","Reece Topley":"high","Jason Holder":"high","Cameron Green":"high","tim Southee":"high","Tim Southee":"high","Matt Henry":"high","Lungi Ngidi":"high","Prasidh Krishna":"high","Avesh Khan":"high","Harshit Rana":"high","Josh Little":"high","Fazalhaq Farooqi":"high","Dushmantha Chameera":"high","Taskin Ahmed":"high","Jhye Richardson":"high","Adam Milne":"high","Nathan Coulter-Nile":"high","Chris Morris":"high","Mitchell McClenaghan":"high","Doug Bollinger":"high","Dirk Nannes":"high","Ashish Nehra":"high","RP Singh":"high","Umesh Yadav":"high","Navdeep Saini":"high","Kartik Tyagi":"high","Kamlesh Nagarkoti":"high","Akash Deep":"high","Jacques Kallis":"high","Ben Stokes":"high","Mitchell Marsh":"high","Andre Russell":"high","Bhuvneshwar Kumar":"round","Deepak Chahar":"round","Sandeep Sharma":"round","Praveen Kumar":"round","Dwayne Bravo":"round","Hardik Pandya":"round","Kieron Pollard":"round","Harshal Patel":"round","Shardul Thakur":"round","Mohit Sharma":"round","T Natarajan":"round","Mustafizur Rahman":"round","Jaydev Unadkat":"round","Khaleel Ahmed":"round","Mukesh Kumar":"round","Tushar Deshpande":"round","Vaibhav Arora":"round","Yash Dayal":"round","Mukesh Choudhary":"round","Chetan Sakariya":"round","Andrew Tye":"round","Nathan Ellis":"round","Sam Curran":"round","Tom Curran":"round","Chris Jordan":"round","Chris Woakes":"round","David Willey":"round","Wayne Parnell":"round","Naveen-ul-Haq":"round","Marcus Stoinis":"round","Shane Watson":"round","James Faulkner":"round","Angelo Mathews":"round","Thisara Perera":"round","Dwayne Smith":"round","Albie Morkel":"round","Vinay Kumar":"round","Dhawal Kulkarni":"round","Munaf Patel":"round","Siddharth Kaul":"round","Sunil Narine":"mystery","Varun Chakravarthy":"mystery","Ajantha Mendis":"mystery","Mujeeb Ur Rahman":"mystery","Maheesh Theekshana":"mystery","Muttiah Muralitharan":"mystery","Rashid Khan":"quick","Wanindu Hasaranga":"quick","Ravi Bishnoi":"quick","Anil Kumble":"quick","Ravindra Jadeja":"quick","Axar Patel":"quick","Krunal Pandya":"quick","Washington Sundar":"quick","Sai Kishore":"quick","Harpreet Brar":"quick","Shahbaz Ahmed":"quick","Keshav Maharaj":"quick","Mitchell Santner":"quick","Akeal Hosein":"quick","Mohammad Nabi":"quick","Glenn Maxwell":"quick","Liam Livingstone":"quick","Suyash Sharma":"quick","Kuldeep Yadav":"frog","Shane Warne":"spin","Yuzvendra Chahal":"spin","Imran Tahir":"frog","R Ashwin":"pause","Harbhajan Singh":"pause","Amit Mishra":"spin","Piyush Chawla":"spin","Rahul Chahar":"spin","Adam Zampa":"spin","Adil Rashid":"spin","Tabraiz Shamsi":"frog","Noor Ahmad":"frog","Moeen Ali":"spin","Shakib Al Hasan":"spin","Daniel Vettori":"spin","Pragyan Ojha":"spin","Shreyas Gopal":"spin","Karn Sharma":"spin","Mayank Markande":"spin","Murali Kartik":"spin","Ramesh Powar":"spin","Yuvraj Singh":"spin","Rachin Ravindra":"spin"};
const STA={"Virat Kohli":"upright","MS Dhoni":"low","Chris Gayle":"tall","AB de Villiers":"open","Suryakumar Yadav":"open","Rohit Sharma":"relaxed","KL Rahul":"upright","Rishabh Pant":"open","Hardik Pandya":"tall","Andre Russell":"tall","Yashasvi Jaiswal":"tall","Travis Head":"open","Heinrich Klaasen":"tall","Nicholas Pooran":"open","Shubman Gill":"upright","Sanju Samson":"upright","Jos Buttler":"upright","David Warner":"low","Shikhar Dhawan":"relaxed","Gautam Gambhir":"open","Suresh Raina":"low","Yuvraj Singh":"tall","Kieron Pollard":"tall","Rinku Singh":"low","Tilak Varma":"upright","Abhishek Sharma":"tall","Jake Fraser-McGurk":"open","Tristan Stubbs":"tall","Sachin Tendulkar":"upright","Virender Sehwag":"upright","Adam Gilchrist":"tall","Brendon McCullum":"open","Kevin Pietersen":"tall","Steve Smith":"open","Faf du Plessis":"upright","Ruturaj Gaikwad":"upright","Sai Sudharsan":"upright","Glenn Maxwell":"open","David Miller":"upright","Marcus Stoinis":"tall","Liam Livingstone":"tall","Cameron Green":"tall","Shane Watson":"tall","Jacques Kallis":"upright","Rahul Dravid":"upright","Kumar Sangakkara":"upright","Mahela Jayawardene":"relaxed","Ricky Ponting":"upright","Sanath Jayasuriya":"low","Matthew Hayden":"tall","Michael Hussey":"upright","Andrew Symonds":"tall","Yusuf Pathan":"tall"};
const FLDR={"Ravindra Jadeja":96,"AB de Villiers":95,"Andrew Symonds":95,"Suresh Raina":93,"Faf du Plessis":93,"David Miller":92,"Glenn Maxwell":91,"Virat Kohli":91,"Kieron Pollard":90,"Ricky Ponting":90,"Dwayne Bravo":89,"Rinku Singh":89,"Manish Pandey":89,"Martin Guptill":92,"Glenn Phillips":94,"MS Dhoni":88,"Hardik Pandya":88,"Ben Stokes":88,"Riyan Parag":88,"Ravi Bishnoi":87,"Axar Patel":87,"Shubman Gill":86,"Ruturaj Gaikwad":86,"Suryakumar Yadav":86,"David Warner":86,"Mitchell Santner":88,"Trent Boult":85,"Jos Buttler":85,"Sanju Samson":85,"Rishabh Pant":82,"Rohit Sharma":78,"Jasprit Bumrah":66,"Chris Gayle":55};
const SIG={"MS Dhoni":"heli","Hardik Pandya":"heli","Andre Russell":"heli","Rinku Singh":"heli","Rashid Khan":"heli","Kieron Pollard":"heli","Tim David":"heli","Rahul Tewatia":"heli","Suryakumar Yadav":"scoop","Jos Buttler":"scoop","AB de Villiers":"scoop","Tillakaratne Dilshan":"scoop","Rishabh Pant":"rsweep","Glenn Maxwell":"rsweep","Kevin Pietersen":"rsweep","Liam Livingstone":"rsweep","Chris Gayle":"slog","Rohit Sharma":"slog","Nicholas Pooran":"slog","Travis Head":"slog","Brendon McCullum":"slog","Virender Sehwag":"slog","David Warner":"slog","Heinrich Klaasen":"spin","Virat Kohli":"class","Kane Williamson":"class","KL Rahul":"class","Shubman Gill":"class","Sachin Tendulkar":"class","Rahul Dravid":"class","Jacques Kallis":"class","Ricky Ponting":"class","Steve Smith":"class","Kumar Sangakkara":"class","Mahela Jayawardene":"class"};
const hN=t=>{let h=7;for(let k=0;k<t.length;k++)h=(h*31+t.charCodeAt(k))>>>0;return h};
const LHBOWL=new Set("Cooper Connolly;Prashant Veer;Mangesh Yadav;Vignesh Puthur;Ashwani Kumar;M Siddharth;Akash Singh;Trent Boult;Mitchell Starc;Arshdeep Singh;T Natarajan;Mustafizur Rahman;Khaleel Ahmed;Kuldeep Yadav;Ravindra Jadeja;Axar Patel;Noor Ahmad;Jaydev Unadkat;Ashish Nehra;Zaheer Khan;RP Singh;Irfan Pathan;Sam Curran;Marco Jansen;Mitchell Johnson;Doug Bollinger;Dirk Nannes;Mitchell McClenaghan;Daniel Vettori;Mitchell Santner;Rachin Ravindra;Shakib Al Hasan;Keshav Maharaj;Tabraiz Shamsi;Akeal Hosein;Wayne Parnell;David Willey;Reece Topley;Spencer Johnson;Obed McCoy;Daniel Sams;Josh Little;Mohsin Khan;Yash Dayal;Mukesh Choudhary;Chetan Sakariya;Barinder Sran;Pradeep Sangwan;Arshad Khan;Harpreet Brar;Sai Kishore;Shahbaz Ahmed;Shahbaz Nadeem;Pragyan Ojha;Pawan Negi;Iqbal Abdulla;Shadab Jakati;Murali Kartik;Bipul Sharma;Lalit Yadav;Liam Dawson;Sanath Jayasuriya;Yuvraj Singh;Krunal Pandya;Abhishek Sharma;Tilak Varma;Mahipal Lomror;Corey Anderson;James Faulkner;Fazalhaq Farooqi".split(";"));
/* v327 batters who stand with the bat held UP (not grounded) as the bowler runs in, as documented (Hussey started the modern trend) */
const BATUP=new Set(["Steve Smith","Shane Watson","Aaron Finch","Glenn Maxwell","Kevin Pietersen","AB de Villiers","Michael Hussey","Jacques Kallis"]);
function style(i){const p=P[i];if(!p)return{lh:false,bowlLh:false,act:"round",sta:"std",fld:60};const n=p[0],h=hN(n),sp=SPIN.has(n)||/Spin|Ashwin|Chahal|Rashid|Narine|Kuldeep|Murali|Harbhajan|Jadeja|Axar|Chakravarthy|Zampa|Bishnoi|Noor|Tahir/.test(n);
  const act=ACT[n]||(sp?"spin":["round","high","high","round","round","high","round","high","round","sling"][h%10]);
  const lh=LH.has(n),bowlLh=LHBOWL.has(n);
  const sta=STA[n]||["std","open","low","upright","tall","relaxed"][(h>>>7)%6];
  const fld=FLDR[n]||Math.round(48+((h>>>11)%33)+(p[1]==="AR"?6:0)+(p[1]==="BOWL"?-6:0));
  return{lh,bowlLh,act,sta,sig:SIG[n]||"",fld:Math.max(40,Math.min(97,fld)),spin:sp,up:BATUP.has(n)}}
/* player traits [power, rotation, composure, wicket-taking, control, death, flexible(any batting slot)] 25-99; batters from real IPL strike rate/average, bowlers from economy/balls-per-wicket, others from skill + a stable per-player spread */
const ATTR=[[69,72,74,20,20,20,0],[62,70,82,20,20,20,0],[60,67,62,48,68,70,1],[64,66,68,24,24,23,0],[66,62,72,20,20,20,0],[49,70,76,20,20,20,0],[68,66,62,76,55,62,1],[60,68,78,20,20,20,0],[75,64,70,67,53,55,1],[25,25,25,58,69,65,0],[39,40,38,53,75,78,0],[25,25,25,65,81,78,0],[68,60,68,66,69,65,1],[57,64,64,20,20,20,0],[25,25,25,77,66,77,0],[25,25,25,69,71,80,0],[62,60,65,20,20,20,0],[25,25,25,70,80,78,0],[76,62,73,20,20,20,1],[76,62,66,55,53,50,1],[80,60,64,65,56,59,1],[25,25,25,76,76,80,0],[47,65,70,20,20,20,0],[35,37,37,56,75,73,0],[66,60,67,20,20,20,0],[64,61,70,20,20,20,0],[25,25,25,69,65,62,0],[72,70,80,20,20,20,1],[65,60,60,38,72,68,0],[99,60,72,20,20,20,0],[82,61,68,20,20,20,0],[57,74,79,20,20,20,0],[76,71,76,20,20,20,1],[90,63,74,20,20,20,0],[25,25,25,75,66,61,0],[89,56,59,62,64,62,1],[25,25,25,64,64,57,0],[94,62,68,20,20,20,0],[25,25,25,66,82,80,0],[25,25,25,64,85,82,0],[25,25,25,72,68,61,0],[92,58,70,20,20,20,0],[56,58,62,20,20,20,0],[37,62,64,64,67,63,1],[42,60,62,20,20,20,0],[25,25,25,66,77,68,0],[66,62,60,20,20,20,0],[99,44,50,60,82,84,0],[99,54,64,74,47,47,1],[49,64,67,20,20,20,0],[76,63,70,20,20,20,0],[25,25,25,71,71,67,0],[67,60,67,68,68,70,1],[59,67,74,20,20,20,1],[60,60,61,20,20,20,0],[54,58,62,20,20,20,0],[25,25,25,74,65,70,0],[60,70,65,68,70,62,1],[49,65,68,20,20,20,0],[25,25,25,66,57,52,0],[25,25,25,72,69,72,0],[74,65,72,20,20,20,1],[79,54,61,20,20,20,0],[68,68,79,20,20,20,0],[65,62,58,48,72,75,0],[25,25,25,71,64,66,0],[25,25,25,66,56,58,0],[62,75,90,20,20,20,0],[72,54,60,20,20,20,0],[56,66,72,20,20,20,0],[68,54,62,73,63,62,1],[68,78,78,20,20,20,0],[25,25,25,67,66,72,0],[61,63,63,20,20,20,0],[25,25,25,73,56,56,0],[66,56,58,69,69,67,0],[75,60,66,68,57,56,1],[91,58,64,62,58,60,1],[62,66,64,64,48,48,1],[74,64,70,20,20,20,0],[58,60,60,48,54,50,0],[67,68,72,20,20,20,0],[70,62,72,20,20,20,0],[66,66,68,20,20,20,0],[70,68,66,20,20,20,0],[25,25,25,66,65,62,0],[68,62,69,20,20,20,1],[76,66,80,20,20,20,1],[78,58,70,20,20,20,0],[25,25,25,62,72,62,0],[61,62,60,63,66,69,1],[64,62,61,48,58,56,0],[69,67,68,20,20,20,0],[25,25,25,70,75,74,0],[25,25,25,58,68,66,0],[64,77,77,20,20,20,0],[25,25,25,79,63,68,0],[82,62,66,20,20,20,0],[66,59,60,57,62,55,0],[90,57,69,20,20,20,0],[88,70,79,20,20,20,0],[99,52,64,58,60,58,0],[32,34,32,62,60,64,0],[50,70,78,20,20,20,0],[70,74,76,20,20,20,0],[25,25,25,64,56,58,0],[64,66,64,58,58,62,0],[25,25,25,68,63,61,0],[63,68,64,38,72,72,0],[25,25,25,76,50,46,0],[60,71,69,20,20,20,0],[60,70,82,20,20,20,0],[26,28,28,69,80,75,0],[25,25,25,70,62,57,0],[64,78,93,20,20,20,0],[70,72,76,20,20,20,0],[25,25,25,62,57,52,0],[25,25,25,78,62,64,0],[64,67,66,20,20,20,0],[64,68,68,20,20,20,0],[25,25,25,76,54,51,0],[25,25,25,66,68,69,0],[69,71,71,20,20,20,0],[94,60,70,20,20,20,1],[25,25,25,62,66,75,0],[25,25,25,58,70,67,0],[25,25,25,68,54,59,0],[25,25,25,68,74,68,0],[66,70,68,20,20,20,0],[59,66,60,51,61,57,0],[72,58,64,66,66,69,0],[25,25,25,76,67,60,0],[25,25,25,66,66,67,0],[50,52,52,52,62,53,0],[58,60,60,20,20,20,0],[63,65,65,20,20,20,0],[25,25,25,57,60,47,0],[25,25,25,62,62,54,0],[49,51,50,59,60,46,0],[25,25,25,60,68,60,0],[25,25,25,64,69,66,0],[25,25,25,48,72,58,0],[58,70,65,20,20,20,0],[55,62,60,20,20,20,0],[58,60,60,58,62,60,0],[58,66,58,58,56,56,0],[64,68,61,20,20,20,0],[25,25,25,64,64,64,0],[25,25,25,64,66,71,0],[25,25,25,64,66,60,0],[25,25,25,61,57,56,0],[25,25,25,68,61,62,0],[25,25,25,73,64,68,0],[60,64,61,20,20,20,0],[25,25,25,65,65,66,0],[25,25,25,71,66,61,0],[25,25,25,60,62,64,0],[62,64,64,69,50,54,0],[25,25,25,77,55,60,0],[67,64,67,20,20,20,0],[65,64,66,20,20,20,0],[60,62,63,20,20,20,0],[61,62,62,20,20,20,0],[83,61,66,20,20,20,0],[82,58,70,20,20,20,0],[60,62,62,20,20,20,0],[68,62,62,20,20,20,0],[68,65,65,20,20,20,0],[65,66,71,20,20,20,0],[72,61,58,20,20,20,0],[64,66,66,20,20,20,0],[56,58,58,20,20,20,0],[55,57,57,20,20,20,0],[59,56,58,20,20,20,0],[54,60,59,20,20,20,0],[49,51,51,51,51,50,0],[67,58,60,54,54,54,0],[58,66,62,56,58,60,0],[49,51,51,56,63,52,0],[52,54,54,54,57,45,0],[51,53,53,57,58,52,0],[54,57,56,57,60,49,0],[53,55,55,55,58,49,0],[72,60,61,20,20,20,0],[62,61,62,20,20,20,0],[58,60,60,20,20,20,0],[61,63,63,20,20,20,0],[54,56,55,20,20,20,0],[62,64,63,20,20,20,0],[60,62,62,20,20,20,0],[25,25,25,69,65,64,0],[25,25,25,66,66,60,0],[25,25,25,68,68,62,0],[25,25,25,65,68,70,0],[25,25,25,78,70,66,0],[25,25,25,66,66,66,0],[25,25,25,56,68,65,0],[25,25,25,62,66,66,0],[25,25,25,63,70,62,0],[25,25,25,68,68,71,0],[25,25,25,69,67,67,0],[25,25,25,66,66,62,0],[25,25,25,60,55,56,0],[25,25,25,62,68,70,0],[25,25,25,62,60,54,0],[25,25,25,69,60,66,0],[25,25,25,64,64,66,0],[25,25,25,62,62,62,0],[25,25,25,66,65,58,0],[25,25,25,68,66,56,0],[25,25,25,66,61,66,0],[25,25,25,55,55,54,0],[25,25,25,63,63,65,0],[25,25,25,55,55,54,0],[25,25,25,55,55,55,0],[25,25,25,64,61,66,0],[25,25,25,53,53,53,0],[70,70,72,64,67,63,1],[72,70,76,20,20,20,0],[65,68,74,20,20,20,0],[66,68,67,69,72,62,1],[62,75,68,65,65,67,0],[63,58,58,60,62,58,1],[75,64,66,68,63,62,0],[65,67,70,20,20,20,0],[76,64,68,20,20,20,0],[25,25,25,73,70,64,0],[25,25,25,68,67,66,0],[25,25,25,67,64,58,0],[59,62,60,61,67,62,0],[61,59,56,63,57,58,0],[64,59,65,20,20,20,0],[68,60,66,20,20,20,0],[69,64,66,20,20,20,0],[25,25,25,70,66,67,0],[25,25,25,67,62,68,0],[25,25,25,64,62,66,0],[25,25,25,76,70,73,0],[25,25,25,62,68,66,0],[25,25,25,62,62,61,0],[63,65,65,61,66,67,0],[25,25,25,67,66,59,0],[69,60,64,20,20,20,0],[64,72,75,20,20,20,0],[80,57,66,20,20,20,0],[80,59,67,20,20,20,0],[67,64,74,20,20,20,0],[51,53,53,60,47,50,0],[59,61,61,62,64,60,0],[72,58,60,58,58,58,0],[76,54,60,59,47,48,0],[63,56,60,54,54,54,0],[55,57,57,56,66,56,0],[25,25,25,64,67,74,0],[25,25,25,70,68,60,0],[25,25,25,60,64,67,0],[25,25,25,63,62,55,0],[25,25,25,73,69,74,0],[25,25,25,65,68,54,0],[25,25,25,60,61,56,0],[25,25,25,66,64,63,0],[25,25,25,64,63,56,0],[25,25,25,60,60,65,0],[25,25,25,60,60,62,0],[25,25,25,63,58,57,0],[25,25,25,67,67,64,0],[64,66,72,20,20,20,0],[62,63,70,20,20,20,0],[63,64,70,20,20,20,0],[64,60,65,20,20,20,0],[67,69,69,20,20,20,0],[68,70,70,20,20,20,0],[62,65,62,65,68,58,0],[53,55,55,60,50,54,0],[25,25,25,64,56,57,0],[58,60,60,57,60,51,0],[54,56,56,62,58,56,0],[54,56,56,56,56,57,0],[50,52,52,56,58,53,0],[25,25,25,62,62,57,0],[55,61,58,20,20,20,0],[60,63,60,20,20,20,0],[25,25,25,60,60,58,0],[25,25,25,58,68,60,0],[54,56,56,20,20,20,0],[60,64,60,20,20,20,0],[47,49,49,49,49,48,0],[60,62,62,20,20,20,0],[25,25,25,57,68,60,0],[57,60,55,63,59,63,0],[53,62,62,20,20,20,0],[59,61,63,20,20,20,0],[58,61,60,60,56,50,0],[60,62,57,53,56,60,0],[60,57,58,20,20,20,0],[61,63,62,69,66,66,0],[67,70,79,20,20,20,0],[64,59,70,20,20,20,0],[65,67,67,66,76,66,0],[59,60,60,20,20,20,0],[66,67,69,20,20,20,0],[60,69,64,20,20,20,0],[66,66,66,62,68,55,1],[58,68,60,62,66,62,0],[25,25,25,68,70,60,0],[25,25,25,68,68,56,0],[25,25,25,61,70,60,0],[25,25,25,70,70,68,0],[25,25,25,72,72,73,0],[25,25,25,67,66,58,0],[25,25,25,66,68,64,0],[25,25,25,61,65,53,0],[25,25,25,68,66,61,0],[25,25,25,66,70,60,0],[25,25,25,61,66,60,0],[52,66,64,20,20,20,0],[56,63,63,20,20,20,0],[61,58,58,20,20,20,0],[57,59,59,62,61,64,0],[60,64,59,58,63,60,0],[25,25,25,62,62,64,0],[51,60,53,53,53,54,0],[60,59,60,20,20,20,0],[62,64,64,20,20,20,0],[61,55,58,20,20,20,0],[60,62,62,20,20,20,0],[25,25,25,64,62,56,0],[25,25,25,62,62,60,0],[25,25,25,54,70,68,0],[25,25,25,59,60,53,0],[58,60,60,20,20,20,0],[57,59,59,20,20,20,0],[68,62,66,20,20,20,0],[66,64,72,20,20,20,0],[66,68,68,20,20,20,0],[70,66,74,20,20,20,0],[64,64,66,20,20,20,0],[64,71,69,20,20,20,0],[57,68,64,58,64,54,0],[60,58,56,60,57,51,0],[25,25,25,70,74,70,0],[25,25,25,66,70,64,0],[25,25,25,72,71,70,0],[25,25,25,70,72,69,0],[62,71,64,68,62,62,0],[25,25,25,71,73,68,0],[53,55,54,53,50,48,0],[60,68,66,64,63,60,0],[59,64,63,20,20,20,0],[60,65,62,57,60,47,0],[63,68,66,20,20,20,0],[65,62,66,20,20,20,0],[70,64,70,20,20,20,0],[68,69,64,70,69,70,0],[25,25,25,75,70,65,0],[25,25,25,66,74,69,0],[59,58,59,54,50,48,0],[25,25,25,68,68,69,0],[59,62,64,20,20,20,0],[58,70,63,56,62,60,0],[62,64,63,64,64,66,0],[51,64,58,62,58,62,0],[64,70,68,20,20,20,0],[56,66,55,58,59,55,0],[56,70,63,20,20,20,0],[25,25,25,63,70,68,0],[52,54,54,62,51,54,0],[25,25,25,66,64,62,0],[25,25,25,68,69,64,0],[25,25,25,64,66,60,0],[68,54,60,20,20,20,0],[68,70,70,20,20,20,0],[62,65,66,60,63,54,0],[64,66,66,20,20,20,0],[25,25,25,48,69,70,0],[63,66,66,20,20,20,0],[25,25,25,70,72,79,0],[76,78,78,20,20,20,0],[63,66,68,20,20,20,0],[61,69,66,20,20,20,0],[25,25,25,49,88,82,0],[25,25,25,63,72,64,0],[25,25,25,70,68,64,0],[25,25,25,70,72,61,0],[68,64,60,64,62,61,0],[66,57,61,65,64,62,0],[25,25,25,68,74,62,0],[25,25,25,62,64,55,0],[25,25,25,64,60,62,0],[25,25,25,58,66,58,0],[25,25,25,62,58,60,0],[25,25,25,55,66,52,0],[25,25,25,56,60,58,0]];
ATTR.splice(393, 0,[30,32,30,74,68,74,0],[32,34,32,72,72,68,0],[34,36,34,70,68,68,0],[28,30,28,72,68,68,0],[74,70,74,56,64,60,1],[64,62,64,70,70,68,0],[72,58,62,72,66,68,0],[68,64,66,66,68,66,1],[74,64,68,20,20,20,0],[62,60,62,68,66,64,0]);

const _ATTR_FIXES = {
  "Vaibhav Suryavanshi": [92, 68, 76, 20, 20, 20, 0],
  "Priyansh Arya": [86, 65, 70, 20, 20, 20, 0],
  "Ashutosh Sharma": [82, 64, 70, 20, 20, 20, 0],
  "Nehal Wadhera": [76, 68, 70, 20, 20, 20, 0],
  "Angkrish Raghuvanshi": [74, 72, 75, 20, 20, 20, 0],
  "Prabhsimran Singh": [78, 66, 72, 20, 20, 20, 0],
  "Dhruv Jurel": [72, 70, 74, 20, 20, 20, 0],
  "Prasidh Krishna": [25, 25, 25, 76, 72, 70, 0],
  "Arshdeep Singh": [25, 25, 25, 76, 70, 76, 0],
  "T Natarajan": [25, 25, 25, 70, 70, 78, 0],
  "Mohammed Siraj": [25, 25, 25, 70, 68, 66, 0],
  "Mohammed Shami": [25, 25, 25, 70, 66, 64, 0],
  "Varun Chakravarthy": [25, 25, 25, 78, 76, 72, 0],
  "Josh Hazlewood": [25, 25, 25, 76, 78, 75, 0],
  "Noor Ahmad": [25, 25, 25, 76, 74, 76, 0],
  "Anshul Kamboj": [38, 42, 42, 74, 72, 70, 0],
  "Rasikh Salam": [32, 34, 34, 72, 68, 72, 0],
  "Kartik Tyagi": [25, 25, 25, 70, 65, 68, 0],
  "Prince Yadav": [25, 25, 25, 68, 68, 66, 0],
  "Ashwani Kumar": [25, 25, 25, 72, 66, 68, 0],
  "Harshit Rana": [36, 36, 36, 74, 70, 72, 0],
  "Sai Kishore": [28, 30, 30, 76, 74, 68, 0],
  "Khaleel Ahmed": [25, 25, 25, 70, 68, 66, 0],
  "Suyash Sharma": [25, 25, 25, 72, 70, 66, 0],
  "Digvesh Rathi": [25, 25, 25, 72, 74, 68, 0],
  "Vignesh Puthur": [25, 25, 25, 68, 68, 64, 0],
  "Krunal Pandya": [66, 62, 64, 62, 74, 70, 1],
  "Ravindra Jadeja": [66, 68, 68, 60, 74, 72, 1],
  "Axar Patel": [68, 66, 64, 62, 76, 75, 1],
  "Washington Sundar": [64, 68, 66, 58, 74, 72, 1],
  "Hardik Pandya": [82, 64, 70, 64, 62, 66, 1],
  "R Ashwin": [45, 50, 50, 64, 78, 76, 0],
  "Glenn McGrath": [25, 25, 25, 66, 88, 82, 0],
  "Brett Lee": [32, 35, 35, 66, 72, 72, 0],
  "Murali Kartik": [25, 25, 25, 60, 72, 68, 0],
  "Jayant Yadav": [36, 40, 40, 58, 72, 62, 0],
  "Harpreet Brar": [52, 54, 54, 62, 72, 64, 0],
  "Lockie Ferguson": [25, 25, 25, 68, 64, 64, 0],
  "Anrich Nortje": [25, 25, 25, 68, 62, 64, 0],
  "Harshal Patel": [34, 34, 34, 76, 62, 70, 0],
  "Avesh Khan": [25, 25, 25, 68, 62, 66, 0],
  "Matt Henry": [28, 30, 30, 72, 72, 66, 0],
  "Jason Holder": [62, 60, 58, 72, 72, 70, 0],
  "Nathan Ellis": [25, 25, 25, 72, 70, 76, 0],
  "Akeal Hosein": [42, 44, 44, 64, 74, 70, 0]
};
P.forEach((p, idx) => { const f = _ATTR_FIXES[p[0]]; if (f && idx < ATTR.length) ATTR[idx] = f; });

const attr=i=>{const a=ATTR[i]||[40,40,40,30,30,30,0];return{pw:a[0],rt:a[1],cp:a[2],wk:a[3],ct:a[4],dt:a[5],flex:!!a[6]}};
/* Pro tactics: named fielding spots [name, dx, dy, deep] (dx<0 = off side, dx>0 = leg side; dy<0 = behind the batter) and the rules for a legal field */
const SLOTS=[["Slip",-26,-92,0],["Gully",-58,-68,0],["Point",-82,-34,0],["Cover",-80,12,0],["Mid-off",-46,64,0],["Mid-on",46,64,0],["Midwicket",84,16,0],["Square leg",84,-34,0],["Short fine leg",46,-84,0],
["Third man",-88,-138,1],["Deep point",-150,-40,1],["Deep cover",-140,52,1],["Long-off",-62,150,1],["Long-on",62,150,1],["Deep midwicket",142,52,1],["Deep square leg",150,-40,1],["Fine leg",82,-140,1],["Cow corner",126,98,1]];
const slotOf=n=>SLOTS.find(a=>a[0]===n);
function spotStats(sp){const o={deep:0,leg:0,behind:0,offD:0,offI:0,legD:0,legI:0};for(const n of sp){const q=slotOf(n);if(!q)continue;if(q[3])o.deep++;if(q[1]>0){o.leg++;if(q[2]<-74)o.behind++}if(q[1]<0){q[3]?o.offD++:o.offI++}else{q[3]?o.legD++:o.legI++}}return o}
/* phase: 0 powerplay, 1 middle, 2 death */
const maxOut=ph=>ph===0?2:ph===2?5:4;
function spotsLegal(sp,ph){if(!Array.isArray(sp)||sp.length!==9||new Set(sp).size!==9||sp.some(n=>!slotOf(n)))return"Pick 9 different fielding spots";const k=spotStats(sp);if(k.deep>maxOut(ph))return"Max "+maxOut(ph)+" outside the circle in this phase";if(k.leg>5)return"Max 5 on the leg side";if(k.behind>2)return"Max 2 behind square leg";return""}
const PRESPOT={att:["Slip","Gully","Point","Cover","Mid-off","Mid-on","Midwicket","Square leg","Short fine leg"],bal:["Slip","Point","Cover","Mid-off","Mid-on","Midwicket","Square leg","Deep cover","Fine leg"],balm:["Slip","Point","Cover","Mid-off","Mid-on","Midwicket","Long-on","Deep cover","Fine leg"],def:["Deep point","Deep cover","Long-off","Long-on","Short fine leg","Point","Cover","Mid-off","Midwicket"],death:["Third man","Deep cover","Long-off","Long-on","Deep midwicket","Point","Cover","Mid-off","Square leg"]};
const presetSpots=(f,ph)=>{if(ph===0&&(f==="def"||f==="death"))return PRESPOT.bal.slice();if(ph===1&&f==="death")return PRESPOT.def.slice();return(f==="bal"&&ph>0?PRESPOT.balm:PRESPOT[f]||PRESPOT.bal).slice();};
const fldOfSpots=sp=>{const d=spotStats(sp).deep;return d<=1?"att":d<=3?"bal":d===4?"def":"death"};
/* ---- bowling arsenal & batting repertoire: what each player can really do (so a bowler only has HIS variations, a batter only HIS shots) ----
   pace: Y yorker · B bouncer · O outswing · I inswing · C off-cutter · L leg-cutter · S slower ball     spin: G googly/doosra · A arm ball/quick slider · K carrom/flipper · F flight & dip
   (good length, seam-up and a wide ball are in every bowler's bag) */
const ARS={"Arshdeep Singh":"Y B O I S","Zaheer Khan":"Y B I O S","Shane Watson":"Y B O S","Digvesh Rathi":"G F","Vignesh Puthur":"G F","Ashwani Kumar":"Y S B","Prince Yadav":"O S Y","Kuldeep Sen":"B Y S","M Siddharth":"A F","Akash Singh":"I Y S","Jasprit Bumrah":"Y B S I","Lasith Malinga":"Y S I B","Mitchell Starc":"Y B I S","Pat Cummins":"Y B O S C","Kagiso Rabada":"Y B S O","Trent Boult":"I O Y S","Josh Hazlewood":"O C B S","Jofra Archer":"Y B S O","Mohammed Shami":"O I Y C","Dale Steyn":"O I B Y","Morne Morkel":"B C O S","Mohammed Siraj":"I Y B O","Andre Russell":"B Y S","Arshdeep Singh":"Y S I O","Brett Lee":"Y B I S","Bhuvneshwar Kumar":"O I S Y C","Mitchell Johnson":"B Y I","Matheesha Pathirana":"Y S B","Anrich Nortje":"B Y S","Mustafizur Rahman":"C L S Y","Mark Wood":"B Y S","Glenn McGrath":"O C B","Zaheer Khan":"I O Y S","Deepak Chahar":"I O S","Hardik Pandya":"B S Y C","Lockie Ferguson":"B Y S","Prasidh Krishna":"B O C Y","Harshal Patel":"S Y C L","Praveen Kumar":"I O S","RP Singh":"I O Y","Shaun Tait":"Y B","Dwayne Bravo":"S Y C L","Kieron Pollard":"S C","Ben Stokes":"B S Y","Mitchell McClenaghan":"Y I B","T Natarajan":"Y S","Sandeep Sharma":"O I S C","Umesh Yadav":"B O","Ishant Sharma":"B C","Tim Southee":"O I Y","Matt Henry":"O I","Lungi Ngidi":"S C B","Ashish Nehra":"I O C","Mohit Sharma":"S C Y","Marco Jansen":"B O","Khaleel Ahmed":"I O","Avesh Khan":"B Y S","Mayank Yadav":"B Y","Harshit Rana":"B Y S","Shardul Thakur":"C S L","Jaydev Unadkat":"S C O","Nathan Coulter-Nile":"B S Y","Chris Woakes":"O I C","Sam Curran":"S Y I","Shivam Dube":"S","Dhawal Kulkarni":"O I","Munaf Patel":"C S","Vinay Kumar":"S C","Doug Bollinger":"I C","Dirk Nannes":"Y S","Andrew Tye":"S C Y","Umran Malik":"B Y","Kyle Jamieson":"B O","Jhye Richardson":"B O Y","Nuwan Thushara":"Y S","Rashid Khan":"G A F","Shane Warne":"F K G A","R Ashwin":"K A F","Kuldeep Yadav":"G F A","Yuzvendra Chahal":"G F A","Varun Chakravarthy":"K G A F","Imran Tahir":"G F A","Ravindra Jadeja":"A F","Wanindu Hasaranga":"G F A","Muttiah Muralitharan":"G F A","Sunil Narine":"K G A","Daniel Vettori":"F A","Noor Ahmad":"G A F","Harbhajan Singh":"G A F","Anil Kumble":"A K F","Yuvraj Singh":"A F","Ravi Bishnoi":"G F A","Pragyan Ojha":"A F","Adam Zampa":"G F A","Keshav Maharaj":"A F","Glenn Maxwell":"A F","Axar Patel":"A F","Piyush Chawla":"G F","Abhishek Sharma":"A","Tabraiz Shamsi":"G F A","Maheesh Theekshana":"K G A","Mujeeb Ur Rahman":"K G A","Ajantha Mendis":"K G A F","Sai Kishore":"A F","Amit Mishra":"G F","Adil Rashid":"G F A","Washington Sundar":"A F","Krunal Pandya":"A F","Suyash Sharma":"G F","Mayank Markande":"G F","Murali Kartik":"A F","Rahul Chahar":"G F A","Moeen Ali":"F A","Mitchell Santner":"A F","Sanath Jayasuriya":"A","Shakib Al Hasan":"A F K","Rachin Ravindra":"A F","Yusuf Pathan":"A F","JP Duminy":"A F","Liam Livingstone":"G F A","Irfan Pathan":"I O S C Y","Shaun Pollock":"O I C S Y","Shane Watson":"O S B C Y","Jacques Kallis":"O B C S","Chris Morris":"Y B S O","James Faulkner":"S C Y B","Mitchell Marsh":"B S O C","Marcus Stoinis":"S B C O","Cameron Green":"B O S","Andrew Symonds":"S C A","Dwayne Smith":"S C","Albie Morkel":"I O Y S","Farveez Maharoof":"O C S","Rajat Bhatia":"S C L","Stuart Binny":"O I S","Prasidh Krishna":"B Y C O S","T Natarajan":"Y S C B","Mayank Yadav":"B Y S","Harshit Rana":"B Y S C O","Khaleel Ahmed":"I O S B","Mohammed Siraj":"I Y B O S","Sai Kishore":"A F K","Suyash Sharma":"G F A","Digvesh Rathi":"G F K","Vignesh Puthur":"G F A","Anshul Kamboj":"Y I O B S","Rasikh Salam":"Y S C B","Kartik Tyagi":"B Y O S","Prince Yadav":"Y S O C","Ashwani Kumar":"Y S B C","Mukesh Kumar":"Y O I C S","Yash Dayal":"Y I S O C","Vaibhav Arora":"O I S B","Tushar Deshpande":"B C S Y","Akash Deep":"O I B Y","Umran Malik":"B Y S","Kuldeep Sen":"B Y S","Josh Hazlewood":"O C B S Y","Noor Ahmad":"G A F","Varun Chakravarthy":"K G A F","Ravi Bishnoi":"G F A","Yuzvendra Chahal":"G F A","Kuldeep Yadav":"G F A","Jason Holder":"C Y S B O","Nathan Ellis":"S C Y B","Akeal Hosein":"A F K","Keshav Maharaj":"A F G","Matt Henry":"O I B S","Lungi Ngidi":"S C B Y","Eshan Malinga":"Y S C B","Allah Ghazanfar":"K G A F","Auqib Dar":"O I Y S","Blessing Muzarabani":"B C O Y","Corbin Bosch":"B Y S C","Jamie Overton":"B S C Y","Cooper Connolly":"A F","Prashant Veer":"A F G","Mangesh Yadav":"G F A","Riyan Parag":"G A F","Nitish Kumar Reddy":"S C B","Angelo Mathews":"O S C"};
const ARSTOK={pace:["Y","B","O","I","C","L","S"],spin:["G","A","K","F"]};
function arsenal(i){const p=P[i];if(!p)return[];const n=p[0],v=ARS[n];if(v)return v.split(" ");
  const sp=SPIN.has(n),r=p[3],h=hN(n);const k=sp?(r>=84?3:r>=78?3:2):(r>=84?5:r>=80?4:r>=75?3:2);const pool=ARSTOK[sp?"spin":"pace"].slice();
  const out=[];if(sp)out.push("F");let j=0;while(out.length<k&&pool.length&&j<12){const c=pool[(h+j*3+(out.length*7))%pool.length];if(!out.includes(c))out.push(c);j++}return out}
/* batting repertoire: ramp/scoop only for the 360-degree players; sweep for almost everyone except a few who never sweep; tail-enders cannot loft or sweep */
const RAMP=new Set("AB de Villiers;Suryakumar Yadav;Jos Buttler;Tillakaratne Dilshan;Rishabh Pant;Glenn Maxwell;Dinesh Karthik;Sanju Samson;Quinton de Kock;Phil Salt;Ishan Kishan;Jitesh Sharma;Brendon McCullum;Adam Gilchrist;Nicholas Pooran;Heinrich Klaasen;Liam Livingstone;Tilak Varma;Rinku Singh".split(";"));
const NOSWEEP=new Set("Chris Gayle;MS Dhoni;Hardik Pandya;Andre Russell;Rinku Singh;Kieron Pollard;Tim David;Hashim Amla;Gautam Gambhir;Shikhar Dhawan;Ajinkya Rahane;Murali Vijay;Ruturaj Gaikwad;Shubman Gill;Yashasvi Jaiswal;Mitchell Starc".split(";"));
function realRamp(n){try{const R=typeof PROF!=="undefined"?PROF:require("./profiles.js");const s=R&&R.s&&R.s[n];return !!(s&&s.ramp&&s.ramp[0]>=.004)}catch(e){return false}} // players who really play the ramp / scoop (Cricinfo shot tracking)
const CLASSICAL_NO_RAMP=new Set("Virat Kohli;Kane Williamson;KL Rahul;Shubman Gill;Ruturaj Gaikwad;Sai Sudharsan;Sachin Tendulkar;Rahul Dravid;Jacques Kallis;Ricky Ponting;Mahela Jayawardene;Kumar Sangakkara;Steve Smith;Faf du Plessis;Ajinkya Rahane;Devon Conway;Michael Hussey;VVS Laxman;Cheteshwar Pujara;S Badrinath;Manish Pandey;Shreyas Iyer;Karun Nair;Rohit Sharma;Chris Gayle;David Warner;Travis Head;Virender Sehwag;Matthew Hayden;Shane Watson;MS Dhoni;Hardik Pandya;Andre Russell;Kieron Pollard".split(";"));
const CRSH={};
function batShots(i){const p=P[i];if(!p)return{ramp:false,sweep:true,loft:true};const n=p[0];if(CRSH[n])return CRSH[n];const r=p[3],bat=p[1]==="BAT"||p[1]==="WK"||p[1]==="AR";const tail=p[1]==="BOWL"&&r<85;
  return{ramp:!tail&&!CLASSICAL_NO_RAMP.has(n)&&(RAMP.has(n)||realRamp(n)),sweep:!tail&&!NOSWEEP.has(n)&&(bat||hN(n)%3!==0),loft:!tail}}
const BAT_AR=new Set("Cooper Connolly;Hardik Pandya;Cameron Green;Marcus Stoinis;Shivam Dube;Nitish Kumar Reddy;Glenn Maxwell;Liam Livingstone;Mitchell Marsh;Riyan Parag;Abhishek Sharma;Venkatesh Iyer;Will Jacks;Rachin Ravindra;Daryl Mitchell;Kieron Pollard;Shane Watson;Jacques Kallis;Yuvraj Singh;Yusuf Pathan;Andrew Symonds;JP Duminy;Rahul Tewatia;Deepak Hooda;Kyle Mayers;Sherfane Rutherford;Jacob Bethell;Kamindu Mendis;Naman Dhir;Ramandeep Singh;Vijay Shankar;Azmatullah Omarzai".split(";"));
const BOWL_AR=new Set("Corbin Bosch;Jamie Overton;Prashant Veer;Mangesh Yadav;Sunil Narine;Ravindra Jadeja;Axar Patel;Andre Russell;Dwayne Bravo;Sam Curran;Marco Jansen;Krunal Pandya;Washington Sundar;Mitchell Santner;Jason Holder;Shardul Thakur;Harpreet Brar;Shahbaz Ahmed;Chris Morris;Irfan Pathan;Shaun Pollock;James Faulkner;Albie Morkel;Romario Shepherd;Tom Curran;David Willey;Sean Abbott;Daniel Sams;Moeen Ali;Shakib Al Hasan".split(";"));
// Calibrate key IPL superstar & legend ratings + base prices so Marquee & Role Sets reflect true IPL stature
const _RATING_FIXES = {
  "Hardik Pandya": [2.0, 90],
  "Andre Russell": [2.0, 91],
  "Ravindra Jadeja": [2.0, 90],
  "Sunil Narine": [2.0, 90],
  "Rishabh Pant": [2.0, 90],
  "Nicholas Pooran": [2.0, 89],
  "KL Rahul": [2.0, 89],
  "Shubman Gill": [2.0, 89],
  "Shreyas Iyer": [2.0, 88],
  "Mitchell Starc": [2.0, 89],
  "Pat Cummins": [2.0, 89],
  "Josh Hazlewood": [2.0, 88],
  "Trent Boult": [2.0, 89],
  "Yuzvendra Chahal": [2.0, 89],
  "Dwayne Bravo": [1.5, 89],
  "Kieron Pollard": [1.5, 89],
  "Shane Watson": [1.5, 89],
  "Jacques Kallis": [1.5, 89],
  "Muttiah Muralitharan": [1.5, 89],
  "Glenn McGrath": [1.5, 89],
  "Shaun Pollock": [1.5, 88],
  "Kumar Sangakkara": [1.5, 88],
  "Shikhar Dhawan": [1.5, 88],
  "Bhuvneshwar Kumar": [1.5, 88],
  "Mohammed Shami": [1.5, 88],
  "Kuldeep Yadav": [1.5, 88],
  "Arshdeep Singh": [1.5, 88],
  "Axar Patel": [1.5, 88],
  "Ben Stokes": [1.5, 87],
  "Faf du Plessis": [1.25, 87],
  "Gautam Gambhir": [1.25, 87],
  "Zaheer Khan": [1.25, 87],
  "Brett Lee": [1.25, 87],
  "R Ashwin": [1.25, 87],
  "Matheesha Pathirana": [1.25, 87],
  "Cameron Green": [1.25, 86],
  "Devon Conway": [1.0, 86],
  "Harshal Patel": [1.0, 85],
  "T Natarajan": [1.0, 85],
  "Marco Jansen": [1.0, 84],
  "Noor Ahmad": [1.0, 84],
  "Prasidh Krishna": [1.0, 84],
  "Harshit Rana": [0.75, 83],

  "Vaibhav Suryavanshi": [1.25, 87],
  "Priyansh Arya": [0.75, 83],
  "Ashutosh Sharma": [0.75, 82],
  "Nehal Wadhera": [0.75, 81],
  "Angkrish Raghuvanshi": [0.75, 82],
  "Prabhsimran Singh": [1.0, 86],
  "Dhruv Jurel": [1.0, 86],
  "Jitesh Sharma": [0.75, 82],
  "Abhishek Porel": [0.75, 81],
  "Ryan Rickelton": [1.0, 85],
  "Dewald Brevis": [1.0, 84],
  "Mitchell Santner": [1.0, 85],
  "Krunal Pandya": [1.0, 86],
  "Naman Dhir": [0.75, 81],
  "Vipraj Nigam": [0.5, 79],
  "Romario Shepherd": [0.75, 81],
  "Ramandeep Singh": [0.75, 80],
  "Harpreet Brar": [0.75, 80],
  "Prasidh Krishna": [1.25, 87],
  "Varun Chakravarthy": [1.5, 89],
  "Noor Ahmad": [1.25, 87],
  "Josh Hazlewood": [2.0, 90],
  "Anshul Kamboj": [1.0, 84],
  "Rasikh Salam": [0.75, 82],
  "Kartik Tyagi": [0.75, 80],
  "Prince Yadav": [0.75, 80],
  "Ashwani Kumar": [0.75, 80],
  "Digvesh Rathi": [0.75, 82],
  "Vignesh Puthur": [0.5, 79],
  "Suyash Sharma": [0.75, 81],
  "Harshit Rana": [1.0, 85],
  "Sai Kishore": [1.0, 84],
  "Khaleel Ahmed": [1.0, 84],
  "Vaibhav Arora": [0.75, 82],
  "Yash Dayal": [0.75, 82],
  "Mukesh Kumar": [0.75, 82],
  "Tushar Deshpande": [0.75, 81],
  "Akash Deep": [0.75, 81],
  "Jason Holder": [1.0, 84],
  "Nathan Ellis": [0.75, 83],
  "Akeal Hosein": [0.75, 82],
  "Jake Fraser-McGurk": [0.5, 78],
  "Devon Conway": [0.75, 82],
  "Jonny Bairstow": [0.75, 83],
  "Glenn Maxwell": [0.75, 82],
  "Liam Livingstone": [0.75, 82],
  "Venkatesh Iyer": [0.75, 80],
  "Deepak Hooda": [0.3, 75],
  "Rahul Tripathi": [0.3, 76],
  "Vijay Shankar": [0.3, 75],
  "Mohammed Shami": [1.0, 85],
  "Anrich Nortje": [0.75, 82],
  "Mohit Sharma": [0.5, 77],
  "Maheesh Theekshana": [0.5, 79],
  "Gerald Coetzee": [0.5, 78],
  "Spencer Johnson": [0.3, 76],
  "Karn Sharma": [0.3, 75],
  "Mahipal Lomror": [0.3, 75]
};
P.forEach(p => {
  const fx = _RATING_FIXES[p[0]];
  if (fx) { p[2] = fx[0]; p[3] = fx[1]; }
});

const DUAL_STAR_AR = new Set("Hardik Pandya;Andre Russell;Ravindra Jadeja;Sunil Narine;Shane Watson;Jacques Kallis;Dwayne Bravo;Axar Patel;Ben Stokes;Shaun Pollock;Shakib Al Hasan;Andrew Symonds;Irfan Pathan;Chris Morris;Cameron Green;Marcus Stoinis;Mitchell Marsh;Sam Curran;Marco Jansen;Kieron Pollard;Krunal Pandya;Washington Sundar;Mitchell Santner;Jason Holder;Azmatullah Omarzai;Moeen Ali".split(";"));
const BOWL_PART_AR = new Set("Shivam Dube;Abhishek Sharma;Riyan Parag;Venkatesh Iyer;Rahul Tewatia;Daryl Mitchell;Deepak Hooda;Vijay Shankar;Naman Dhir;Ramandeep Singh;Kyle Mayers;Sherfane Rutherford".split(";"));

/* v450: Decoupled Real-Life Bat / Bowl / Field Ratings + 4x4x4 Sub-Stats + Bowling Phase Tags
   - OVR (P[i][3]) stays intact for auction value & franchise valuation (ARs reflect dual-role value).
   - Match engine & UI read true individual baseBatSkill(i), baseBowlSkill(i), baseFldSkill(i), and getSubStats(i). */
const AR_SPLIT = {
  // Elite Batting-Leaning Dual ARs (true individual bat & bowl)
  "Andre Russell": [85, 79], "Hardik Pandya": [84, 80], "Shane Watson": [85, 80], "Jacques Kallis": [86, 79],
  "Ben Stokes": [83, 78], "Cameron Green": [83, 77], "Mitchell Marsh": [83, 75], "Marcus Stoinis": [82, 76],
  "Azmatullah Omarzai": [78, 76],
  // Elite Bowling-First ARs
  "Sunil Narine": [74, 89], "Ravindra Jadeja": [78, 86], "Dwayne Bravo": [72, 88], "Axar Patel": [77, 85],
  "Shaun Pollock": [72, 87], "Krunal Pandya": [74, 83], "Shakib Al Hasan": [75, 83], "Irfan Pathan": [73, 83],
  "Mitchell Santner": [69, 84], "Chris Morris": [72, 83], "Washington Sundar": [70, 82], "Marco Jansen": [69, 83],
  "Jason Holder": [69, 82], "Sam Curran": [73, 81], "James Faulkner": [72, 81], "Shardul Thakur": [67, 82],
  "Albie Morkel": [73, 80], "Romario Shepherd": [71, 79], "Harpreet Brar": [66, 79], "Shahbaz Ahmed": [69, 78],
  "Moeen Ali": [74, 77], "David Willey": [66, 77], "Sean Abbott": [66, 77], "Tom Curran": [65, 76],
  "Daniel Sams": [65, 75], "Mohammad Nabi": [71, 78], "Thisara Perera": [71, 77], "Angelo Mathews": [74, 78],
  "Corbin Bosch": [71, 76], "Jamie Overton": [72, 76], "Prashant Veer": [71, 78], "Mangesh Yadav": [70, 75],
  "Krishnappa Gowtham": [68, 75], "Farveez Maharoof": [68, 75], "Rajat Bhatia": [68, 75], "Dwaine Pretorius": [68, 75],
  "Daniel Christian": [70, 75], "Pawan Negi": [67, 74], "Rishi Dhawan": [68, 74], "Arshad Khan": [66, 72],
  // 5th-Bowler Batting ARs
  "Kieron Pollard": [85, 75], "Andrew Symonds": [85, 76], "Yuvraj Singh": [85, 75], "Yusuf Pathan": [83, 74],
  "JP Duminy": [83, 73], "Glenn Maxwell": [82, 74], "Liam Livingstone": [82, 73], "Will Jacks": [82, 73],
  "Rachin Ravindra": [82, 73], "Nitish Kumar Reddy": [82, 72], "Jacob Bethell": [77, 70], "Kamindu Mendis": [79, 72],
  "Sanath Jayasuriya": [84, 74], "Cooper Connolly": [76, 74], "Darren Sammy": [73, 74], "Ravi Bopara": [75, 74],
  "James Hopes": [74, 74], "Colin de Grandhomme": [72, 72], "Ben Cutting": [71, 72], "Liam Dawson": [69, 71],
  "Vipraj Nigam": [71, 72], "Stuart Binny": [71, 71], "Moises Henriques": [72, 71], "Corey Anderson": [73, 71],
  // Part-Time Batting ARs
  "Abhishek Sharma": [86, 68], "Shivam Dube": [84, 68], "Riyan Parag": [84, 68], "Daryl Mitchell": [82, 68],
  "David Hussey": [80, 68], "Rahul Tewatia": [80, 67], "Kyle Mayers": [80, 68], "Naman Dhir": [80, 67],
  "Venkatesh Iyer": [80, 66], "Ramandeep Singh": [79, 67], "Sherfane Rutherford": [78, 65],
  "Deepak Hooda": [75, 64], "Vijay Shankar": [75, 64], "Lalit Yadav": [69, 66], "Mitchell Owen": [72, 66],
  "Laxmi Ratan Shukla": [69, 66], "Abhishek Nayar": [69, 64], "Bipul Sharma": [68, 68], "Akshdeep Nath": [67, 62], "Ajay Mandal": [64, 63]
};
const _BOWL_HITTER = new Set("Rashid Khan;Pat Cummins;R Ashwin;Ravichandran Ashwin;Harbhajan Singh;Deepak Chahar;Mitchell Starc;Bhuvneshwar Kumar;Jofra Archer;Wanindu Hasaranga;Noor Ahmad".split(";"));
const _BOWL_PP = new Set("Bhuvneshwar Kumar;Trent Boult;Deepak Chahar;Mohammed Shami;Mohammed Siraj;Josh Hazlewood;Shaheen Afridi;Zaheer Khan;Praveen Kumar;Chris Woakes;Matt Henry;Khaleel Ahmed;Vaibhav Arora;David Willey;Marco Jansen;Dale Steyn;Glenn McGrath;Tim Southee;Ashish Nehra;Sandeep Sharma;Anshul Kamboj;Yash Dayal;Akash Deep".split(";"));
const _BOWL_DEATH = new Set("Jasprit Bumrah;Lasith Malinga;Matheesha Pathirana;Arshdeep Singh;T Natarajan;Dwayne Bravo;Harshal Patel;Mustafizur Rahman;Mitchell Starc;Jofra Archer;Kagiso Rabada;Pat Cummins;Nathan Ellis;Mohit Sharma;Avesh Khan;Nuwan Thushara;Andre Russell;Hardik Pandya;Chris Morris;James Faulkner;Rasikh Salam;Eshan Malinga;Mukesh Kumar".split(";"));
const _SWING_SET = new Set("Bhuvneshwar Kumar;Trent Boult;Tim Southee;Shaheen Afridi;Deepak Chahar;Mohammed Siraj;Mohammed Shami;Arshdeep Singh;Chris Woakes;Zaheer Khan;Praveen Kumar;Mitchell Starc;Reece Topley;David Willey;Josh Hazlewood;Ashish Nehra;Vinay Kumar;Dhawal Kulkarni;Sandeep Sharma;Jaydev Unadkat;Matt Henry;Vaibhav Arora;Khaleel Ahmed".split(";"));
const _EXPR_SET = new Set("Umran Malik;Lockie Ferguson;Jofra Archer;Mayank Yadav;Anrich Nortje;Kagiso Rabada;Mark Wood;Shoaib Akhtar;Brett Lee;Dale Steyn;Mitchell Johnson;Harshit Rana;Gerald Coetzee;Spencer Johnson;Nuwan Thushara;Matheesha Pathirana;Mitchell Starc;Jasprit Bumrah;Lasith Malinga".split(";"));
const _FIN_SET = new Set("MS Dhoni;AB de Villiers;Andre Russell;Hardik Pandya;Kieron Pollard;Rinku Singh;Heinrich Klaasen;Nicholas Pooran;David Miller;Tim David;Glenn Maxwell;Ravindra Jadeja;Dinesh Karthik;Shimron Hetmyer;Tristan Stubbs;Rahul Tewatia;Shivam Dube;Ashutosh Sharma;Shashank Singh;Yusuf Pathan;Suresh Raina;Marcus Stoinis;Liam Livingstone;Axar Patel;Abdul Samad;Ramandeep Singh;Naman Dhir".split(";"));

function arSubRole(i){const p=P[i];if(!p||p[1]!=="AR")return p?p[1]:"BAT";const sp=AR_SPLIT[p[0]];if(sp)return sp[1]>sp[0]?"bowl_ar":"bat_ar";if(BAT_AR.has(p[0]))return"bat_ar";if(BOWL_AR.has(p[0]))return"bowl_ar";const st=STATS[p[0]]||[0,0,0];return(st[0]>=10&&st[2]/st[0]>=0.45)?"bowl_ar":"bat_ar"}

function bowlPhase(i) {
  const p = P[i]; if (!p) return "MID";
  const n = p[0];
  if (_BOWL_DEATH.has(n)) return "DEATH";
  if (_BOWL_PP.has(n)) return "PP";
  if (SPIN.has(n)) return "MID";
  const a = ARS[n] || "";
  if (a.includes("Y") && a.includes("S")) return "DEATH";
  if (a.includes("O") && a.includes("I")) return "PP";
  return "MID";
}

function baseBatSkill(i) {
  if (CR[i]) return CR[i].bat;
  const p = P[i]; if (!p) return 50;
  const r = p[3], n = p[0], st = STATS[n] || [0, 0, 0];
  if (p[1] === "BAT" || p[1] === "WK") return r;
  if (p[1] === "AR") {
    if (AR_SPLIT[n]) return AR_SPLIT[n][0];
    const rpm = st[0] >= 12 ? (st[1] / st[0]) : 14;
    return Math.max(58, Math.min(r - 2, Math.round(r - (rpm >= 20 ? 3 : rpm >= 13 ? 7 : 12))));
  }
  const cap = _BOWL_HITTER.has(n) ? 65 : 52;
  return Math.min(cap, (_BOWL_HITTER.has(n) ? 46 : 30) + Math.round(st[1] / 38));
}

function arBowlCut(p) {
  if (!p) return 0;
  const n = p[0];
  if (AR_SPLIT[n]) return Math.max(0, p[3] - AR_SPLIT[n][1]);
  const st = STATS[n] || [0, 0, 0];
  const w = st[0] >= 12 ? (st[2] / st[0]) : 0.35;
  return w >= 0.55 ? 2 : w >= 0.38 ? 6 : w >= 0.22 ? 10 : 14;
}

function baseBowlSkill(i) {
  if (CR[i]) return CR[i].bowl;
  const p = P[i]; if (!p) return 50;
  const r = p[3], n = p[0], st = STATS[n] || [0, 0, 0];
  if (p[1] === "BOWL") return r;
  if (p[1] === "AR") return AR_SPLIT[n] ? AR_SPLIT[n][1] : Math.max(55, r - arBowlCut(p));
  return Math.min(35, 20 + Math.round(st[2] * 0.6));
}

function baseFldSkill(i) {
  const p = P[i]; if (!p) return 72;
  const n = p[0];
  if (FLDR[n] != null) return FLDR[n];
  const r = p[3], h = hN(n);
  if (p[1] === "WK") return Math.max(76, Math.min(92, Math.round(78 + (r - 75) * 0.55 + (h % 5) - 2)));
  if (p[1] === "BOWL") return Math.max(58, Math.min(82, Math.round(67 + (h % 11) - 4)));
  if (p[1] === "AR") return Math.max(70, Math.min(89, Math.round(76 + (r - 78) * 0.4 + (h % 7) - 3)));
  return Math.max(68, Math.min(88, Math.round(75 + (r - 78) * 0.35 + (h % 9) - 4)));
}

/* 4 Batting (tim, pow, spn, fin) + 4 Bowling (mov, ctl, var, clu) + 4 Fielding (cat, agi, arm, div)
   Weighted averages match baseBatSkill / baseBowlSkill / baseFldSkill cleanly! */
const _SUB_CACHE = {};
function getSubStats(i) {
  if (_SUB_CACHE[i] && !CR[i]) return _SUB_CACHE[i];
  const p = P[i];
  if (!p) return { bat: { tim: 50, pow: 50, spn: 50, fin: 50 }, bowl: { mov: 50, ctl: 50, var: 50, clu: 50 }, fld: { cat: 70, agi: 70, arm: 70, div: 70 }, phase: "MID" };
  const cl = (v, lo = 25, hi = 99) => Math.max(lo, Math.min(hi, Math.round(v)));
  const n = p[0], role = p[1], h = hN(n), at = attr(i);
  const b0 = baseBatSkill(i), w0 = baseBowlSkill(i), f0 = baseFldSkill(i);
  const sp = SPIN.has(n), ph = bowlPhase(i), arsStr = ARS[n] || "";
  const isFin = _FIN_SET.has(n), isOp = OPEN.has(n), isSw = _SWING_SET.has(n), isEx = _EXPR_SET.has(n);

  // Batting 4-pack: 0.30*tim + 0.25*pow + 0.25*spn + 0.20*fin ~= b0
  const pwBias = clamp01((at.pw - 64) / 25, -1, 1);
  const rtBias = clamp01((at.rt - 64) / 20, -1, 1);
  let pow = b0 + pwBias * 8 + (isFin ? 4 : 0) + (role === "BOWL" ? -3 : 0);
  let tim = b0 + rtBias * 6 + (isOp ? 3 : 0) - (isFin && pwBias > 0.4 ? 3 : 0);
  let spn = b0 + (at.cp - 65) * 0.22 + (OS.has(n) ? -2 : 2) + ((h % 5) - 2);
  let fin = b0 + (isFin ? 6 : isOp ? -3 : 0) + ((h % 5) - 2);
  const bAvg = 0.30 * tim + 0.25 * pow + 0.25 * spn + 0.20 * fin;
  const bShift = b0 - bAvg;
  const bat = { tim: cl(tim + bShift), pow: cl(pow + bShift), spn: cl(spn + bShift), fin: cl(fin + bShift) };

  // Bowling 4-pack: 0.25*mov + 0.30*ctl + 0.25*var + 0.20*clu ~= w0
  const nVars = arsStr ? arsStr.split(" ").length : 2;
  let mov = w0 + (isEx ? 7 : isSw ? 5 : sp ? 2 : 0) + (at.wk - 65) * 0.18;
  let ctl = w0 + (at.ct - 65) * 0.25 + (isEx ? -5 : isSw ? 2 : sp ? 3 : 0);
  let vr = w0 + (nVars - 3) * 2.5 + (arsStr.includes("G") || arsStr.includes("K") ? 4 : 0) + (arsStr.includes("S") || arsStr.includes("C") ? 2 : 0);
  let clu = w0 + (ph === "DEATH" ? 5 : ph === "PP" ? -2 : 0) + (at.dt - 65) * 0.22;
  const wAvg = 0.25 * mov + 0.30 * ctl + 0.25 * vr + 0.20 * clu;
  const wShift = w0 - wAvg;
  const bowl = { mov: cl(mov + wShift, 20, 99), ctl: cl(ctl + wShift, 20, 99), var: cl(vr + wShift, 20, 99), clu: cl(clu + wShift, 20, 99) };

  // Fielding 4-pack: 0.35*cat + 0.25*agi + 0.20*arm + 0.20*div ~= f0
  let cat = f0 + (role === "WK" ? 7 : 0) + ((h % 5) - 2);
  let agi = f0 + (role === "WK" ? -2 : role === "BOWL" ? -3 : 2) + (((h >> 2) % 5) - 2);
  let arm = f0 + (isEx ? 4 : role === "AR" ? 2 : role === "WK" ? -3 : 0) + (((h >> 4) % 5) - 2);
  let div = f0 + (role === "WK" ? 3 : role === "BOWL" ? -3 : 1) + (((h >> 6) % 5) - 2);
  const fAvg = 0.35 * cat + 0.25 * agi + 0.20 * arm + 0.20 * div;
  const fShift = f0 - fAvg;
  const fld = { cat: cl(cat + fShift, 40, 99), agi: cl(agi + fShift, 40, 99), arm: cl(arm + fShift, 40, 99), div: cl(div + fShift, 40, 99) };
  { /* v579 age: older players lose a step in the field (speed, dives, throw), catching holds up; the young are a touch quicker */
    const ag = ageGroup(i);
    const d = ag === "old" ? [-2, -8, -5, -8] : ag === "vet" ? [-1, -4, -2, -4] : ag === "young" ? [0, 3, 0, 2] : null;
    if (d) { fld.cat = cl(fld.cat + d[0], 40, 99); fld.agi = cl(fld.agi + d[1], 40, 99); fld.arm = cl(fld.arm + d[2], 40, 99); fld.div = cl(fld.div + d[3], 40, 99); }
  }

  const out = { bat, bowl, fld, phase: ph };
  if (!CR[i]) _SUB_CACHE[i] = out;
  return out;
}
/* v579 age groups (approximate ages in 2026). Legends (retired greats) count as old. */
const AGE_OLD = new Set("Faf du Plessis;R Ashwin;Ambati Rayudu;Rohit Sharma;Virat Kohli;Dinesh Karthik;Sunil Narine;Andre Russell;Ajinkya Rahane;Bhuvneshwar Kumar;Wriddhiman Saha;Matthew Wade;Mohit Sharma;Mohammed Shami;Shahbaz Nadeem;Jayant Yadav;Saurabh Tiwary;Ishant Sharma;Umesh Yadav;Karn Sharma;Siddharth Kaul;Moeen Ali;Mohammad Nabi;Tim Southee;Jason Roy;David Willey;Chris Woakes;Wayne Parnell;Rilee Rossouw;Keshav Maharaj;Tabraiz Shamsi;Chris Jordan;Reeza Hendricks;Ravindra Jadeja;Glenn Maxwell;Trent Boult;Mitchell Starc;David Miller;Jason Behrendorff;Adil Rashid;Andrew Tye;Liam Dawson;Krishnappa Gowtham;Sheldon Jackson;Gurkeerat Singh Mann;Rishi Dhawan;Manish Pandey;Murugan Ashwin;Rassie van der Dussen;Marcus Stoinis;Jonny Bairstow;Jos Buttler;Suryakumar Yadav;Yuzvendra Chahal;Mark Wood;Harshal Patel".split(";"));
const AGE_VET = new Set("Josh Hazlewood;Quinton de Kock;Adam Zampa;Sam Billings;Matt Henry;Daniel Sams;Lockie Ferguson;Mandeep Singh;Ankit Rajpoot;Barinder Sran;Jaydev Unadkat;Evin Lewis;Shai Hope;Kyle Mayers;Jason Holder;Alex Carey;Tim Seifert;Litton Das;Mitchell Marsh;Pat Cummins;Hardik Pandya;KL Rahul;Jasprit Bumrah;Dushmantha Chameera;Shardul Thakur;Krunal Pandya;Axar Patel;Mayank Agarwal;Sandeep Sharma;Rahul Tewatia;Deepak Chahar;Nitish Rana;Rahul Tripathi;Karun Nair;Vijay Shankar;Mohammed Siraj;Kuldeep Yadav;Sanju Samson;Ben Stokes;Daryl Mitchell;Devon Conway;Mitchell Santner;Rovman Powell;Nathan Ellis;Akeal Hosein;Sean Abbott;Pawan Negi;Shreyas Gopal;Abhinav Manohar;KS Bharat;Vishnu Vinod;Mukesh Kumar;Venkatesh Iyer;Heinrich Klaasen;Aiden Markram;Travis Head;T Natarajan;Anrich Nortje;Liam Livingstone".split(";"));
function ageGroup(i) { const p = P[i]; if (!p) return "prime"; const n = p[0]; if (p[4] === "L" || AGE_OLD.has(n)) return "old"; if (AGE_VET.has(n)) return "vet"; if (YOUNG.has(n)) return "young"; return "prime"; }
function clamp01(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/* v310 career mode: 8 reserved player slots at the END of P. They never appear in auctions, squads or lists
   (everything that lists players stops at NREAL); a career match fills one with the user's own cricketer. */
const NREAL=P.length;
for(let k=0;k<8;k++)P.push(["Career Slot "+(k+1),"AR",.2,50,"C"]);
const _tier=r=>r>=93?2:r>=90?1.5:r>=87?1.25:r>=84?1:r>=80?.75:r>=77?.5:r>=74?.3:.2;
function setCareer(i,c){
  if(!(i>=NREAL&&i<NREAL+8)||!c)return false;
  const old=P[i][0];[LH,LHBOWL,SPIN,OPEN].forEach(S=>S.delete(old));delete ACT[old];delete STA[old];delete FLDR[old];
  const name=String(c.name||"Career Player").replace(/[<>"'`]/g,"").slice(0,24)||"Career Player";
  const role=["BAT","BOWL","AR","WK"].includes(c.role)?c.role:"AR",bat=Math.max(20,Math.min(99,Math.round(+c.bat||50))),bowl=Math.max(20,Math.min(99,Math.round(+c.bowl||30)));
  const main=role==="BOWL"?bowl:role==="AR"?Math.max(bat,bowl):bat;
  P[i][0]=name;P[i][1]=role;P[i][2]=_tier(main);P[i][3]=main;P[i][4]="C";
  CR[i]={bat,bowl};
  if(c.lh)LH.add(name);if(c.bowlLh)LHBOWL.add(name);if(c.spin)SPIN.add(name);if(c.open)OPEN.add(name);
  if(c.act)ACT[name]=c.act;if(c.sta)STA[name]=c.sta;FLDR[name]=Math.max(40,Math.min(97,Math.round(+c.fld||65)));
  ATTR[i]=[bat-4,bat,Math.max(25,bat-8),role==="BAT"||role==="WK"?20:bowl,role==="BAT"||role==="WK"?20:bowl-3,role==="BAT"||role==="WK"?20:bowl-6,role==="AR"?1:0].map(v=>Math.max(5,Math.min(99,Math.round(v))));
  /* v326 his own technique: attributes from his batting style and skill tree, the variations he has learned, his signature shot */
  if(Array.isArray(c.attr)&&c.attr.length===7)ATTR[i]=c.attr.map(v=>Math.max(5,Math.min(99,Math.round(+v||40))));
  delete ARS[old];delete SIG[old];delete CRSH[old];BATUP.delete(old);if(c.up)BATUP.add(name);
  if(Array.isArray(c.ars))ARS[name]=c.ars.filter(x=>/^[YBOICLSGAKF]$/.test(x)).join(" ");
  if(typeof c.sig==="string"&&/^(class|slog|spin|rsweep|scoop|heli)$/.test(c.sig))SIG[name]=c.sig;
  if(c.shots&&typeof c.shots==="object")CRSH[name]={ramp:!!c.shots.ramp,sweep:!!c.shots.sweep,loft:c.shots.loft!==false};
  return true}
const CAREER_N=8,GEN0=NREAL+CAREER_N; /* v322: a pool of made-up local cricketers for club and state teams in Career mode (never in any auction or list) */
const GRP=[];Object.keys(D).forEach(k=>D[k].split(";").forEach(()=>GRP.push(k))); /* which franchise list each real player came from */
(function(){let x=20261121;const rnd=()=>{x=(x*1103515245+12345)%2147483648;return x/2147483648};
  const FN="Aarav Aditya Ajay Akash Aman Amit Anand Anil Ankit Arjun Arun Ashish Ayush Deepak Dev Dhruv Gaurav Harsh Hemant Ishan Jatin Karan Kartik Kunal Lalit Manish Mohit Naveen Nikhil Nitin Omkar Pankaj Pranav Prateek Rahul Raj Rakesh Rohan Sagar Sahil Sameer Sanjay Saurabh Shivam Siddharth Sumit Tarun Tushar Varun Vikas Vinay Vishal Yash Yogesh Abhay Chirag Darshan Girish Hari Kiran Madhav Murali Prakash Ravi Sriram Venkat Vignesh Arnav Kabir Parth Rishi Tanmay".split(" ");
  const LN="Patil Kulkarni Deshmukh Jadhav Pawar Shinde More Gaikwad Iyer Iyengar Rao Reddy Naidu Nair Menon Pillai Das Ghosh Bose Mukherjee Banerjee Chatterjee Sen Singh Yadav Chauhan Rathore Sharma Verma Gupta Agarwal Mishra Tiwari Pandey Dubey Joshi Bhatt Desai Mehta Shah Parikh Thakur Negi Rawat Bisht Saini Malik Sandhu Gill Dhillon Bajwa Kumar Prasad Swamy Hegde Shetty Kamath Bhat Patel Solanki Chaudhary Mahajan Kapoor Khanna".split(" ");
  const used=new Set();
  for(let k=0;k<240;k++){let nm;do{nm=FN[Math.floor(rnd()*FN.length)]+" "+LN[Math.floor(rnd()*LN.length)]}while(used.has(nm));used.add(nm);
    const u=rnd(),role=u<.36?"BAT":u<.7?"BOWL":u<.9?"AR":"WK",lvl=k<120?38+rnd()*24:56+rnd()*20,r=Math.round(lvl);
    const bat=Math.round(role==="BOWL"?r*.55+rnd()*8:role==="AR"?r-2+rnd()*4:r),bowl=Math.round(role==="BAT"||role==="WK"?20:role==="AR"?r-4+rnd()*6:r);
    const i=P.length;P.push([nm,role,_tier(r),r,"G"]);CR[i]={bat,bowl};
    if(rnd()<.28)LH.add(nm);if((role==="BOWL"||role==="AR")&&rnd()<.38)SPIN.add(nm);else if((role==="BOWL"||role==="AR")&&rnd()<.18)LHBOWL.add(nm);
    ATTR[i]=[bat-4,bat,Math.max(25,bat-8),role==="BAT"||role==="WK"?20:bowl,role==="BAT"||role==="WK"?20:bowl-3,role==="BAT"||role==="WK"?20:bowl-6,role==="AR"?1:0].map(v=>Math.max(5,Math.min(99,Math.round(v))))}
})();
const isCareerSlot=i=>i>=NREAL&&i<GEN0,isGenPlayer=i=>i>=GEN0&&i<P.length;
const api={NREAL,GEN0,GRP,isGenPlayer,setCareer,isCareerSlot,CR,ARS,arsenal,batShots,P,OS,SPIN,OPEN,YOUNG,BAT_AR,BOWL_AR,arSubRole,AR_SPLIT,baseBatSkill,baseBowlSkill,baseFldSkill,arBowlCut,getSubStats,bowlPhase,TEAMS,TC,MQ,IPL_SETS,IPL_SET_META,isUncappedPlayer,so,setName,setCode,buildIPLAuctionOrder,bt,STATS,FR,style,ATTR,attr,SLOTS,slotOf,spotStats,spotsLegal,presetSpots,fldOfSpots,maxOut};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.DATA=api;
})(typeof window!=="undefined"?window:globalThis);
