// A simple profile page; expand as needed.
export const showProfile = async (req, res) => {
  // req.user is set by passport.session
  res.render('pages/profile', {
    title: 'Your Profile'
  });
};
