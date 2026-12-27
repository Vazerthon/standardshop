const appBaseUrl = "/standardshop";

export const routes = {
  shoppingList: `${appBaseUrl}/`,
  templates: `${appBaseUrl}/templates`,
  template: `${appBaseUrl}/template/:templateId`,
  history: `${appBaseUrl}/history`,
  tasks: `${appBaseUrl}/tasks`,
  tasksArchive: `${appBaseUrl}/tasks-archive`,
  makeTemplateRoute: (id: string) => `${appBaseUrl}/template/${id}`,
};
