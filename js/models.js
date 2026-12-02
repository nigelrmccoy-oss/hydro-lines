// 3D model loading and placement for Ontario power grid
// Loads GLB models for stations, generating plants, and transmission towers
// Models are placed on the globe when camera is within 8000 m distance

const C = window.Cesium;
const models = {};
const loadedModels = {
  transformer_station: null,
  hydro_gs: null,
  gas_gs: null,
  wind_turbine: null,
  solar_farm: null,
  tower_500kv: null,
  tower_230kv: null
};
const modelPromises = {};
const towerInstances = new Set();
const MAX_TOWERS = 400;
const TOWER_SPACING = 400; // meters

// Load a model from data/models/ directory
async function loadModel(name) {
  if (loadedModels[name]) {
    return loadedModels[name];
  }

  if (!modelPromises[name]) {
    modelPromises[name] = new Promise(async (resolve, reject) => {
      try {
        const response = await fetch(`data/models/${name}.glb`);
        if (!response.ok) {
          console.warn(`Failed to load model ${name}.glb: ${response.status}`);
          resolve(null);
          return;
        }

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const model = await C.Model.fromGltfAsync({
          url: url,
          minimumPixelSize: 10,
          maximumScale: 20000
        });

        loadedModels[name] = model;
        resolve(model);
      } catch (error) {
        console.warn(`Error loading model ${name}:`, error);
        resolve(null);
      }
    });
  }

  return modelPromises[name];
}

// Create a wind turbine cluster (6 turbines in a ring)
function createWindCluster(position, rotation, scale) {
  const group = new C.Entity({
    position: position,
    orientation: rotation,
    model: {
      scale: scale,
      minimumPixelSize: 20
    }
  });

  // Create 6 turbines in a circle
  const turbines = [];
  const radius = 30; // meters between turbines
  const turbineScale = 0.8;

  for (let i = 0; i < 6; i++) {
    const angle = (i * 2 * Math.PI) / 6;
    const turbinePos = new C.Cartesian3(
      position.x + Math.sin(angle) * radius,
      position.y,
      position.z + Math.cos(angle) * radius
    );

    turbines.push(new C.Entity({
      position: turbinePos,
      orientation: rotation,
      model: {
        scale: turbineScale,
        minimumPixelSize: 15
      }
    }));
  }

  return { group, turbines };
}

// Place models on the globe
export function placeModels(viewer, modelData, gensData) {
  const entities = viewer.entities;

  // Clear existing model entities
  entities.remove(models);
  models.entities = {};
  towerInstances.clear();

  // Place transformer stations
  for (const bus of modelData.buses) {
    if (bus.kind === 'station') {
      const entity = new C.Entity({
        id: `station-${bus.id}`,
        position: C.Cartesian3.fromDegrees(bus.lon, bus.lat, 0),
        name: bus.name,
        description: bus.pos_est ? 'Approximate location' : undefined,
        model: {
          uri: `data/models/transformer_station.glb`,
          minimumPixelSize: 20,
          maximumScale: 5000,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 8000)
        }
      });

      entities.add(entity);
      models.entities[`station-${bus.id}`] = entity;
    }
  }

  // Place generating stations
  for (const station of gensData.stations) {
    if (station.fuel === 'HYDRO') {
      const entity = new C.Entity({
        id: `gen-${station.id}`,
        position: C.Cartesian3.fromDegrees(station.lon, station.lat, 0),
        name: station.name,
        description: station.pos_est ? 'Approximate location' : undefined,
        model: {
          uri: `data/models/hydro_gs.glb`,
          minimumPixelSize: 20,
          maximumScale: 5000,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 8000)
        }
      });

      entities.add(entity);
      models.entities[`gen-${station.id}`] = entity;
    }
    else if (station.fuel === 'GAS') {
      const entity = new C.Entity({
        id: `gen-${station.id}`,
        position: C.Cartesian3.fromDegrees(station.lon, station.lat, 0),
        name: station.name,
        description: station.pos_est ? 'Approximate location' : undefined,
        model: {
          uri: `data/models/gas_gs.glb`,
          minimumPixelSize: 20,
          maximumScale: 5000,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 8000)
        }
      });

      entities.add(entity);
      models.entities[`gen-${station.id}`] = entity;
    }
    else if (station.fuel === 'SOLAR') {
      const entity = new C.Entity({
        id: `gen-${station.id}`,
        position: C.Cartesian3.fromDegrees(station.lon, station.lat, 0),
        name: station.name,
        description: station.pos_est ? 'Approximate location' : undefined,
        model: {
          uri: `data/models/solar_farm.glb`,
          minimumPixelSize: 20,
          maximumScale: 5000,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 8000)
        }
      });

      entities.add(entity);
      models.entities[`gen-${station.id}`] = entity;
    }
    else if (station.fuel === 'WIND') {
      // Wind turbines are placed as a cluster
      const position = C.Cartesian3.fromDegrees(station.lon, station.lat, 0);
      const rotation = C.Transforms.eastNorthUp(position);
      const scale = 1.0;

      const windCluster = createWindCluster(position, rotation, scale);
      entities.add(windCluster.group);
      windCluster.turbines.forEach(turbine => entities.add(turbine));

      models.entities[`gen-${station.id}`] = windCluster.group;
    }
  }

  // Place transmission towers along lines
  // This will be implemented in part 2 when we wire up the integration
}

// Update tower placement based on visible lines
export function updateTowers(viewer, linesData) {
  // Clear existing towers
  towerInstances.forEach(entity => viewer.entities.remove(entity));
  towerInstances.clear();

  // Place towers along visible lines
  for (const feature of linesData.features) {
    const props = feature.properties;
    const coordinates = feature.geometry.coordinates;

    if (coordinates.length === 0) continue;

    const towerModel = props.kv >= 500 ? 'tower_500kv' : 'tower_230kv';

    // Place towers every 400 meters along the line
    for (let i = 0; i < coordinates.length - 1; i++) {
      const start = coordinates[i];
      const end = coordinates[i + 1];

      // Calculate distance between points
      const distance = C.Cartesian3.distance(
        C.Cartesian3.fromDegrees(start[0], start[1]),
        C.Cartesian3.fromDegrees(end[0], end[1])
      );

      if (distance < TOWER_SPACING) continue;

      // Place tower at midpoint
      const midLon = (start[0] + end[0]) / 2;
      const midLat = (start[1] + end[1]) / 2;

      const position = C.Cartesian3.fromDegrees(midLon, midLat, 0);
      const orientation = C.Transforms.eastNorthUp(position);

      const entity = new C.Entity({
        position: position,
        orientation: orientation,
        model: {
          uri: `data/models/${towerModel}.glb`,
          minimumPixelSize: 10,
          maximumScale: 2000,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 5000)
        }
      });

      viewer.entities.add(entity);
      towerInstances.add(entity);

      // Cap at MAX_TOWERS
      if (towerInstances.size >= MAX_TOWERS) {
        break;
      }
    }

    if (towerInstances.size >= MAX_TOWERS) {
      break;
    }
  }
}

// Clean up resources
export function cleanupModels() {
  Object.values(modelPromises).forEach(promise => {
    if (promise && promise.then) {
      promise.then(model => {
        if (model && model.destroy) {
          model.destroy();
        }
      });
    }
  });

  towerInstances.clear();
}
