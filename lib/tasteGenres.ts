/**
 * The onboarding wizard's picker seed: genres, each with a curated list of
 * popular artists. Mehfil has no catalogue of its own — songs are fetched at
 * runtime by searching JioSaavn for the picked artists/genres — so this is only
 * the list the listener chooses FROM. Broad, Spotify-style coverage, JioSaavn-
 * catalogue-friendly (Indian languages + global pop/hip-hop/EDM/K-pop/Latin/R&B,
 * which JioSaavn carries). Kept in step with the app's copy
 * (lib/data/taste_genres.dart).
 */
export type Genre = { id: string; label: string; emoji: string; artists: string[] };

export const GENRES: Genre[] = [
  { id: 'bollywood', label: 'Bollywood', emoji: '🎬', artists: ['Arijit Singh', 'Pritam', 'Shreya Ghoshal', 'A.R. Rahman', 'Sonu Nigam', 'Neha Kakkar', 'Amit Trivedi', 'Jubin Nautiyal', 'Vishal-Shekhar', 'Sachin-Jigar', 'Tanishk Bagchi', 'Darshan Raval'] },
  { id: 'punjabi', label: 'Punjabi', emoji: '🪘', artists: ['Diljit Dosanjh', 'AP Dhillon', 'Sidhu Moose Wala', 'Karan Aujla', 'Guru Randhawa', 'Shubh', 'Ammy Virk', 'B Praak', 'Jass Manak', 'Yo Yo Honey Singh', 'Ranjit Bawa', 'Nimrat Khaira'] },
  { id: 'romance', label: 'Romance', emoji: '❤️', artists: ['Arijit Singh', 'Atif Aslam', 'Armaan Malik', 'Shreya Ghoshal', 'Jubin Nautiyal', 'Rahat Fateh Ali Khan', 'Palak Muchhal', 'Darshan Raval', 'KK', 'Neeti Mohan', 'Mohit Chauhan', 'Ash King'] },
  { id: 'pop', label: 'Global Pop', emoji: '✨', artists: ['Taylor Swift', 'The Weeknd', 'Ed Sheeran', 'Dua Lipa', 'Justin Bieber', 'Billie Eilish', 'Ariana Grande', 'Bruno Mars', 'Coldplay', 'Charlie Puth', 'Post Malone', 'Selena Gomez'] },
  { id: 'hiphop', label: 'Hip-Hop', emoji: '🎤', artists: ['Divine', 'Raftaar', 'Badshah', 'KR$NA', 'Seedhe Maut', 'Emiway Bantai', 'MC Stan', 'Ikka', 'Naezy', 'Dino James', 'Raga', 'Kendrick Lamar'] },
  { id: 'nineties', label: '90s Nostalgia', emoji: '📼', artists: ['Kumar Sanu', 'Alka Yagnik', 'Udit Narayan', 'Kishore Kumar', 'Lata Mangeshkar', 'Sonu Nigam', 'Abhijeet', 'Anuradha Paudwal', 'A.R. Rahman', 'Hariharan', 'Kavita Krishnamurthy', 'Jatin-Lalit'] },
  { id: 'indie', label: 'Indie', emoji: '🎸', artists: ['Prateek Kuhad', 'Anuv Jain', 'The Local Train', 'When Chai Met Toast', 'Ritviz', 'Taba Chake', 'Osho Jain', 'Peter Cat Recording Co', 'Lifafa', 'Zaeden', 'Sanam', 'Kaavish'] },
  { id: 'devotional', label: 'Devotional', emoji: '🕉️', artists: ['Kailash Kher', 'Anup Jalota', 'Hariharan', 'Jagjit Singh', 'Anuradha Paudwal', 'Shankar Mahadevan', 'Suresh Wadkar', 'Hansraj Raghuwanshi', 'Maithili Thakur', 'Lata Mangeshkar', 'Krishna Das', 'Sonu Nigam'] },
  { id: 'sufi', label: 'Sufi', emoji: '🎶', artists: ['Rahat Fateh Ali Khan', 'Nusrat Fateh Ali Khan', 'Kailash Kher', 'A.R. Rahman', 'Abida Parveen', 'Harshdeep Kaur', 'Kavita Seth', 'Jubin Nautiyal', 'Farhan Saeed', 'Shafqat Amanat Ali', 'Sain Zahoor', 'Nooran Sisters'] },
  { id: 'dance', label: 'Dance / EDM', emoji: '🔊', artists: ['Guru Randhawa', 'Badshah', 'Yo Yo Honey Singh', 'Nucleya', 'Alan Walker', 'Marshmello', 'David Guetta', 'KSHMR', 'Ritviz', 'DJ Snake', 'Calvin Harris', 'Zaeden'] },
  { id: 'rock', label: 'Rock', emoji: '🤘', artists: ['Coldplay', 'Linkin Park', 'Imagine Dragons', 'Arctic Monkeys', 'The Local Train', 'Indian Ocean', 'Parikrama', 'OneRepublic', 'Maroon 5', 'Agnee', 'Green Day', 'Nirvana'] },
  { id: 'kpop', label: 'K-Pop', emoji: '🇰🇷', artists: ['BTS', 'BLACKPINK', 'TWICE', 'Stray Kids', 'SEVENTEEN', 'EXO', 'NCT 127', 'Red Velvet', 'IU', 'TXT', 'ITZY', 'aespa'] },
  { id: 'latin', label: 'Latin', emoji: '💃', artists: ['Bad Bunny', 'Shakira', 'J Balvin', 'Karol G', 'Daddy Yankee', 'Maluma', 'Rosalía', 'Ozuna', 'Enrique Iglesias', 'Luis Fonsi', 'Rauw Alejandro', 'Anitta'] },
  { id: 'rnb', label: 'R&B / Soul', emoji: '🎷', artists: ['The Weeknd', 'SZA', 'Frank Ocean', 'Beyoncé', 'Rihanna', 'Usher', 'Chris Brown', 'Alicia Keys', 'John Legend', 'Miguel', 'Daniel Caesar', 'H.E.R.'] },
  { id: 'tamil', label: 'Tamil', emoji: '🌴', artists: ['A.R. Rahman', 'Anirudh Ravichander', 'Yuvan Shankar Raja', 'Sid Sriram', 'Harris Jayaraj', 'G.V. Prakash Kumar', 'Santhosh Narayanan', 'Devi Sri Prasad', 'Shankar Mahadevan', 'Hiphop Tamizha', 'D. Imman', 'Dhanush'] },
  { id: 'telugu', label: 'Telugu', emoji: '🌟', artists: ['Devi Sri Prasad', 'Thaman S', 'Anirudh Ravichander', 'Sid Sriram', 'S. P. Balasubrahmanyam', 'Armaan Malik', 'Mangli', 'Kaala Bhairava', 'M. M. Keeravani', 'Sunidhi Chauhan', 'Chinmayi', 'Geetha Madhuri'] },
  { id: 'kannada', label: 'Kannada', emoji: '🌺', artists: ['Vijay Prakash', 'Sonu Nigam', 'Sanjith Hegde', 'Vasuki Vaibhav', 'Armaan Malik', 'Arjun Janya', 'V. Harikrishna', 'Raghu Dixit', 'Chandan Shetty', 'Shreya Ghoshal', 'Anirudh Ravichander', 'Rajesh Krishnan'] },
  { id: 'malayalam', label: 'Malayalam', emoji: '🥥', artists: ['K. J. Yesudas', 'Vidyasagar', 'Gopi Sundar', 'Sushin Shyam', 'Vineeth Sreenivasan', 'Shreya Ghoshal', 'Sithara Krishnakumar', 'Najim Arshad', 'K. S. Chithra', 'Vijay Yesudas', 'Dabzee', 'Sooraj Santhosh'] },
  { id: 'bengali', label: 'Bengali', emoji: '🎻', artists: ['Arijit Singh', 'Shreya Ghoshal', 'Anupam Roy', 'Rupankar', 'Nachiketa', 'Rupam Islam', 'Lagnajita Chakraborty', 'Iman Chakraborty', 'Shaan', 'Kabir Suman', 'Anweshaa', 'Somlata'] },
  { id: 'marathi', label: 'Marathi', emoji: '🚩', artists: ['Ajay-Atul', 'Shankar Mahadevan', 'Avadhoot Gupte', 'Bela Shende', 'Vaishali Samant', 'Adarsh Shinde', 'Hariharan', 'Swapnil Bandodkar', 'Rahul Deshpande', 'Sonu Nigam', 'Shreya Ghoshal', 'Nilesh Moharir'] },
  { id: 'bhojpuri', label: 'Bhojpuri', emoji: '🌾', artists: ['Pawan Singh', 'Khesari Lal Yadav', 'Dinesh Lal Yadav', 'Ritesh Pandey', 'Pramod Premi Yadav', 'Arvind Akela Kallu', 'Ankush Raja', 'Neelkamal Singh', 'Shilpi Raj', 'Antra Singh Priyanka', 'Gunjan Singh', 'Samar Singh'] },
  { id: 'ghazal', label: 'Ghazal', emoji: '🌹', artists: ['Jagjit Singh', 'Ghulam Ali', 'Mehdi Hassan', 'Pankaj Udhas', 'Talat Aziz', 'Anup Jalota', 'Begum Akhtar', 'Hariharan', 'Farida Khanum', 'Chitra Singh', 'Rahat Fateh Ali Khan', 'Abida Parveen'] },
  { id: 'lofi', label: 'Lo-fi & Chill', emoji: '🌙', artists: ['Prateek Kuhad', 'Anuv Jain', 'Ritviz', 'Taba Chake', 'Lauv', 'Joji', 'Powfu', 'Rex Orange County', 'Clairo', 'Cigarettes After Sex', 'Arijit Singh', 'Zaeden'] },
  { id: 'workout', label: 'Workout', emoji: '🏋️', artists: ['Eminem', 'Imagine Dragons', 'David Guetta', 'Dua Lipa', 'Badshah', 'Yo Yo Honey Singh', 'The Weeknd', 'Marshmello', 'KSHMR', 'Diljit Dosanjh', 'DJ Snake', 'Sia'] },
  { id: 'classical', label: 'Classical', emoji: '🎼', artists: ['Ravi Shankar', 'Zakir Hussain', 'Pandit Bhimsen Joshi', 'Hariprasad Chaurasia', 'L. Subramaniam', 'Shivkumar Sharma', 'Ludovico Einaudi', 'Ólafur Arnalds', 'M. S. Subbulakshmi', 'Kaushiki Chakraborty', 'Rahul Sharma', 'Niladri Kumar'] },
];

/** Seeds for the "Popular right now" fallback shown when the wizard is skipped. */
export const POPULAR_SEEDS = ['trending', 'top hits', 'Arijit Singh', 'Diljit Dosanjh', 'party'];

export const genreById = (id: string): Genre | undefined => GENRES.find((g) => g.id === id);

/**
 * The searches a genre's "Best of" playlist is built from. A bare artist name
 * returns that artist's most POPULAR songs — Kailash Kher's and Hariharan's are
 * film romances — so "Best of Devotional" came back full of Bollywood love songs.
 * These are the genre's own words on JioSaavn (bhajan, qawwali, 90s hits…), with
 * an artist only where the name IS the genre. Same list in both apps.
 */
export const GENRE_QUERIES: Record<string, string[]> = {
  bollywood: ['bollywood hits', 'latest hindi songs', 'hindi top 50', 'bollywood dance hits', 'Arijit Singh hits'],
  punjabi: ['punjabi hits', 'new punjabi songs', 'punjabi party songs', 'Diljit Dosanjh hits', 'AP Dhillon'],
  romance: ['romantic hindi songs', 'hindi love songs', 'bollywood romantic hits', 'Arijit Singh romantic', 'romantic duets hindi'],
  pop: ['Taylor Swift', 'The Weeknd', 'Ed Sheeran', 'Dua Lipa', 'Justin Bieber'],
  hiphop: ['desi hip hop', 'hindi rap songs', 'Divine rap', 'Seedhe Maut', 'gully rap'],
  nineties: ['90s hindi hits', '90s bollywood romantic', 'Kumar Sanu hits', 'Alka Yagnik Udit Narayan', '90s evergreen hindi'],
  indie: ['indie hindi songs', 'Prateek Kuhad', 'Anuv Jain', 'indian indie pop', 'The Local Train'],
  devotional: ['bhajan', 'aarti', 'Hanuman Chalisa', 'Krishna bhajan', 'Shiv bhajan'],
  sufi: ['sufi songs', 'qawwali', 'Nusrat Fateh Ali Khan qawwali', 'Rahat Fateh Ali Khan sufi', 'Abida Parveen'],
  dance: ['edm hits', 'party songs hindi', 'bollywood party songs', 'Nucleya', 'Marshmello'],
  rock: ['Coldplay', 'Linkin Park', 'Imagine Dragons', 'Arctic Monkeys', 'The Local Train'],
  kpop: ['BTS', 'BLACKPINK', 'TWICE', 'Stray Kids', 'SEVENTEEN'],
  latin: ['reggaeton', 'Bad Bunny', 'Shakira', 'Karol G', 'Daddy Yankee'],
  rnb: ['The Weeknd', 'SZA', 'Rihanna', 'Usher', 'Alicia Keys'],
  tamil: ['tamil hits', 'new tamil songs', 'Anirudh Ravichander hits', 'A.R. Rahman tamil', 'Sid Sriram tamil'],
  telugu: ['telugu hits', 'new telugu songs', 'Devi Sri Prasad hits', 'Thaman hits', 'telugu melodies'],
  kannada: ['kannada hits', 'new kannada songs', 'Vijay Prakash kannada', 'kannada melodies', 'Sanjith Hegde'],
  malayalam: ['malayalam hits', 'new malayalam songs', 'Sushin Shyam', 'malayalam melodies', 'Vineeth Sreenivasan'],
  bengali: ['bengali hits', 'bangla gaan', 'Anupam Roy', 'rabindra sangeet', 'bengali romantic songs'],
  marathi: ['marathi hits', 'new marathi songs', 'Ajay-Atul marathi', 'marathi lavani', 'Avadhoot Gupte'],
  bhojpuri: ['bhojpuri hits', 'new bhojpuri songs', 'Pawan Singh hits', 'Khesari Lal Yadav', 'bhojpuri dj songs'],
  ghazal: ['ghazal', 'Jagjit Singh ghazal', 'Ghulam Ali ghazal', 'Pankaj Udhas ghazal', 'Mehdi Hassan'],
  lofi: ['lofi hindi', 'chill hindi songs', 'slowed reverb hindi', 'Prateek Kuhad', 'lofi chill'],
  workout: ['gym motivation hindi', 'gym songs punjabi', 'Eminem', 'high energy edm', 'Badshah'],
  classical: ['hindustani classical', 'carnatic music', 'Zakir Hussain tabla', 'Ravi Shankar sitar', 'indian classical instrumental'],
};

/** What to search for a genre's playlist: its own terms, else its lead artists. */
export function genreQueries(g: Genre): string[] {
  return GENRE_QUERIES[g.id] ?? g.artists.slice(0, 5);
}


/**
 * THE WIZARD'S STARTING SELECTION WHEN IT IS REOPENED TO EDIT.
 *
 * "Update your taste" used to open on an empty picker, so the only way to keep
 * what you already had was to remember it and tick it all again — and a stray
 * Done wiped it. Editing should start from what is already true, so reopening
 * and pressing through changes nothing.
 *
 * Two filters, because the saved taste can outlive the seed list above:
 *   • a genre id that no longer exists is dropped — nothing would render it,
 *     and it would be written straight back on Done;
 *   • an artist no longer offered by any KEPT genre is dropped, because the
 *     wizard already prunes exactly those on Next. Pre-ticking one would show a
 *     selection that silently disappears a screen later.
 *
 * Order is preserved so the picker looks the way the listener left it.
 * Mirrored in the app's lib/data/taste_genres.dart — keep the two in step.
 */
export function tasteForEditing(
  genres: string[],
  artists: string[],
): { genres: string[]; artists: string[] } {
  const keptGenres: string[] = [];
  const seenGenre = new Set<string>();
  for (const id of genres) {
    if (genreById(id) && !seenGenre.has(id)) {
      seenGenre.add(id);
      keptGenres.push(id);
    }
  }
  const offered = new Set<string>();
  for (const id of keptGenres) {
    for (const a of genreById(id)?.artists ?? []) offered.add(a);
  }
  const keptArtists: string[] = [];
  const seenArtist = new Set<string>();
  for (const a of artists) {
    if (offered.has(a) && !seenArtist.has(a)) {
      seenArtist.add(a);
      keptArtists.push(a);
    }
  }
  return { genres: keptGenres, artists: keptArtists };
}
